import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Frame } from './ui/frame';
import { BrandLogo, type Brand } from './ui/brand-logo';
import { Icon, type IconName } from './ui/icon';
import { QrCode } from './ui/qr-code';
import { PasswordMeter } from './ui/password-meter';
import {
  federatedStartUrl, LoginApi, LoginError, parseRules, passwordChecker, type FederatedProvider, type LoginErrorCode, type LoginOutcome, type LoginPolicy, type MfaMethod,
  type MfaSetup, type SetupKind,
} from './login-api';
import { groupedKey } from './qr';
import {
  autofillSupported, credentialToJSON, passkeysSupported, toCreationOptions, toRequestOptions, wasCancelled,
} from './webauthn';

/** Today's rules, for a server that does not say (length and the email name). */
const DEFAULT_RULES = parseRules({});

type View =
  | 'loading'
  | 'form'
  | 'reset-request'
  | 'reset-complete'
  | 'signup'
  | 'signup-complete'
  | 'email-code'
  | 'password-expired'
  | 'enroll'
  | 'enroll-code'
  | 'enroll-key'
  | 'setup'
  | 'setup-totp'
  | 'setup-codes'
  | 'mfa'
  | 'redirecting'
  | 'federating'
  | 'no-transaction'
  | 'expired';

const MESSAGES: Record<LoginErrorCode, string> = {
  invalid_credentials: 'Email or password is incorrect.',
  too_many_attempts: 'Too many attempts. Wait 15 minutes, then try again.',
  login_expired: 'This sign-in has expired. Go back to the app and sign in again.',
  passkey_failed: "That passkey didn't work. Try again or use your password.",
  passkey_exists: 'This passkey is already saved.',
  invalid_code: 'That code is wrong or has expired. Request a new one.',
  weak_password: 'Choose a stronger password.',
  not_signed_in: 'You are not signed in.',
  reauth_required: 'Sign in again to make this change.',
  not_found: 'That no longer exists.',
  security_key_required: 'This app needs your security key. Choose “Sign in with a passkey” and use your key.',
  device_key_required: 'That passkey can sync to other devices. Use a security key, Windows Hello, or a passkey kept only on this device.',
  challenge_required: 'We could not confirm you are not a robot. Try again.',
  signup_disabled: 'New accounts cannot be created here. Ask the app owner for an account.',
  second_factor_required: 'This app needs two steps. Sign in with your password, then the code we email you.',
  mfa_setup_required: 'Set up an authenticator app or a passkey to continue.',
  setup_expired: 'Setup timed out. Start again.',
  method_disabled: "That way of signing in isn't available for this app.",
  network_not_allowed: "This app can only be used from its organization's network. Connect to it (or its VPN), then try again.",
  passkey_required: 'Use your passkey to sign in to this app.',
  reset_disabled: "This app doesn't offer password reset. Ask its administrator for help.",
  signup_domain_not_allowed: "Accounts here can only be created with your organization's email address.",
  invitations_closed: "This app isn't accepting new people right now.",
  factor_not_allowed: "This app doesn't accept that kind of second step. Choose another one.",
  network: "Can't reach geeth.world. Check your connection and try again.",
  unknown: 'Something went wrong. Try again.',
};

/** Why a sign-in at an identity provider did not finish (?federated_error= from the auth server). */
export const FEDERATED_MESSAGES: Record<string, string> = {
  cancelled: 'Sign-in was cancelled. Choose how you want to sign in.',
  provider_error: "We couldn't sign you in with that provider. Try again, or sign in another way.",
  email_not_verified: "Your account at that provider has no verified email address, so it can't be used here. Verify it there, or sign in another way.",
  domain_not_allowed: "That provider can't sign you in with this email address. Use your organization's sign-in, or another way.",
  no_account: "There's no account for that email address yet. Ask the app's administrator for access, or sign in another way.",
  account_unavailable: "This account can't sign in. Contact the app's administrator.",
};

/** A wrong first code from a new authenticator app is almost always the phone's clock. */
const WRONG_APP_CODE = 'That code is wrong. Check the time on your phone and try again.';

const domainOf = (email: string) => email.slice(email.lastIndexOf('@') + 1).toLowerCase();

const PROVIDER_ICONS: Record<FederatedProvider['type'], IconName> = { google: 'google', microsoft: 'microsoft', oidc: 'sso' };

/** Leaving the page goes through here, so specs can watch it instead of navigating jsdom. */
export const browser = {
  assign: (url: string) => window.location.assign(url),
};

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrandLogo, Frame, Icon, QrCode, PasswordMeter],
  template: `
    <app-frame>

      @switch (view()) {
        @case ('loading') {
          <div class="state"><span class="spinner" aria-hidden="true"></span><p class="muted" role="status">Loading…</p></div>
        }
        @case ('no-transaction') {
          <span class="state-icon"><app-icon name="arrow" [size]="24" /></span>
          <h1>Nothing to sign in to</h1>
          @if (error(); as message) { <p class="error" role="alert">{{ message }}</p> }
          <p class="muted">Open the app you want to use and choose “Sign in”.</p>
        }
        @case ('federating') {
          <div class="state">
            <span class="spinner" aria-hidden="true"></span>
            <p class="muted" role="status">{{ federatingTo() ? 'Taking you to ' + federatingTo() + '…' : 'Finishing sign-in…' }}</p>
          </div>
        }
        @case ('expired') {
          <span class="state-icon warn"><app-icon name="clock" [size]="24" /></span>
          <h1>Sign-in expired</h1>
          <p class="muted">{{ messages.login_expired }}</p>
        }
        @case ('redirecting') {
          <span class="state-icon ok"><app-icon name="check" [size]="24" /></span>
          <h1>Signed in</h1>
          <p class="muted" role="status">Taking you back to {{ clientName() }}…</p>
          <span class="progress" aria-hidden="true"></span>
        }

        @case ('form') {
          <h1>Sign in</h1>
          <p class="muted">to continue to <strong>{{ clientName() }}</strong></p>

          @if (passkeyButton() || providers().length) {
            <div class="sign-in-options">
              @if (passkeyButton()) {
                <button type="button" class="secondary with-icon" (click)="passkeyLogin()" [disabled]="busy()"><app-icon name="passkey" />Sign in with a passkey</button>
              }
              @for (p of providers(); track p.id) {
                <button type="button" class="secondary with-icon" (click)="federate(p)" [disabled]="busy()">@if (brandOf(p); as b) {<app-brand-logo [brand]="b" />} @else {<app-icon [name]="providerIcon(p)" />}Continue with {{ p.name }}</button>
              }
            </div>
            @if (passwordOn() || emailCodeOn()) {
              <p class="divider"><span>{{ providers().length || !passwordOn() ? 'or use your email' : 'or use your password' }}</span></p>
            }
          }

          @if (passwordOn() || emailCodeOn()) {
          <form (submit)="passwordOn() ? passwordLogin($event, email, password) : requestEmailCode($event, email)" novalidate>
            <label for="email">Email</label>
            <input #email id="email" type="email" name="username" autocomplete="username webauthn"
                   required maxlength="254" autofocus [disabled]="busy()" [value]="rememberedEmail()" (input)="emailChanged(email.value)" />

            @if (realm(); as r) {
              <p class="hint realm" role="status">Your organization signs you in with {{ r.name }}.</p>
            }
            <div class="label-row" [hidden]="!!realm() || !passwordOn()">
              <label for="password">Password</label>
              @if (resetOn()) {
                <button type="button" class="link" (click)="startReset(email.value)" [disabled]="busy()">Forgot password?</button>
              }
            </div>
            <input #password id="password" type="password" name="password" autocomplete="current-password"
                   required maxlength="1024" [disabled]="busy()" [hidden]="!!realm() || !passwordOn()" />

            @if (keepDays(); as days) {
              <label class="check keep-signed-in">
                <input type="checkbox" [checked]="keepChecked()" (change)="setKeep($any($event.target).checked)" [disabled]="busy()" />
                <span>Keep me signed in for {{ days }} {{ days === 1 ? 'day' : 'days' }}</span>
              </label>
              <p class="hint keep-hint" id="keep-hint">{{ keepChecked() ? "On a shared computer, leave this off." : "Off: you're signed out when you close the browser." }}</p>
            }

            @if (error(); as message) {
              <p class="error" role="alert">{{ message }}</p>
            }

            @if (realm(); as r) {
              <button type="submit" class="with-icon" [disabled]="busy()">@if (brandOf(r); as b) {<app-brand-logo [brand]="b" [size]="16" [chip]="true" />} @else {<app-icon [name]="providerIcon(r)" />}Continue with {{ r.name }}</button>
              <button type="button" class="link" (click)="dismissRealm()" [disabled]="busy()">Use a password instead</button>
            } @else if (passwordOn()) {
              <button type="submit" [disabled]="busy()">{{ busy() ? 'Signing in…' : 'Sign in' }}</button>
              @if (emailCodeOn()) {
                <button type="button" class="link" (click)="requestEmailCode($event, email)" [disabled]="busy()">Email me a sign-in code instead</button>
              }
            } @else {
              <button type="submit" [disabled]="busy()">{{ busy() ? 'Sending…' : 'Email me a sign-in code' }}</button>
            }
            @if (checkingRobot()) { <p class="hint" role="status">Checking you're not a robot. This takes a moment…</p> }
            @if (signupEnabled()) {
              <p class="switch"><button type="button" class="link" (click)="startSignup(email.value)" [disabled]="busy()">New here? Create an account</button></p>
            }
          </form>
          } @else {
            @if (keepDays(); as days) {
              <label class="check keep-signed-in">
                <input type="checkbox" [checked]="keepChecked()" (change)="setKeep($any($event.target).checked)" [disabled]="busy()" />
                <span>Keep me signed in for {{ days }} {{ days === 1 ? 'day' : 'days' }}</span>
              </label>
            }
            @if (error(); as message) { <p class="error" role="alert">{{ message }}</p> }
            @if (signupEnabled()) {
              <p class="switch"><button type="button" class="link" (click)="startSignup('')" [disabled]="busy()">New here? Create an account</button></p>
            }
          }
        }

        @case ('email-code') {
          <span class="state-icon"><app-icon name="mail" [size]="24" /></span>
          <h1>Check your email</h1>
          <p class="muted">If <strong>{{ rememberedEmail() }}</strong> has an account, we sent it a sign-in code. It expires in 10 minutes.</p>
          <form (submit)="verifyEmailCode($event, signInCode)" novalidate>
            <label for="sign-in-code">Code</label>
            <input #signInCode id="sign-in-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6"
                   required autofocus [disabled]="busy()" />
            @if (error(); as message) {
              <p class="error" role="alert">{{ message }}</p>
            }
            <button type="submit" [disabled]="busy()">{{ busy() ? 'Signing in…' : 'Sign in' }}</button>
            <button type="button" class="link" (click)="backToSignIn()" [disabled]="busy()">Back to sign in</button>
          </form>
        }

        @case ('password-expired') {
          <span class="state-icon warn"><app-icon name="clock" [size]="24" /></span>
          <h1>Choose a new password</h1>
          <p class="muted">Your password has expired: <strong>{{ clientName() }}</strong> asks for a new one every {{ expiryText() }}. Choose one you haven't used before.</p>
          <form (submit)="changeExpiredPassword($event, expiredPassword)" novalidate>
            <input type="email" name="username" autocomplete="username" [value]="rememberedEmail()" hidden readonly />
            <label for="expired-password">New password</label>
            <input #expiredPassword id="expired-password" type="password" name="new-password" autocomplete="new-password"
                   [attr.minlength]="rules().minLength" [attr.maxlength]="rules().maxLength" required autofocus [disabled]="busy()"
                   aria-describedby="expired-password-rules" />
            <div id="expired-password-rules"><app-password-meter [field]="expiredPassword" [rules]="rules()" [email]="rememberedEmail()" [check]="checkPassword" /></div>
            @if (error(); as message) {
              <p class="error" role="alert">{{ message }}</p>
            }
            <button type="submit" [disabled]="busy()">{{ busy() ? 'Saving…' : 'Save and continue' }}</button>
          </form>
        }

        @case ('signup') {
          <h1>Create your account</h1>
          <p class="muted">to continue to <strong>{{ clientName() }}</strong></p>
          <form (submit)="requestSignup($event, signupName, signupEmail)" novalidate>
            <label for="signup-name">Name</label>
            <input #signupName id="signup-name" type="text" name="name" autocomplete="name" maxlength="100"
                   autofocus [disabled]="busy()" [value]="newName()" />

            <label for="signup-email">Email</label>
            <input #signupEmail id="signup-email" type="email" name="email" autocomplete="email" required maxlength="254"
                   [disabled]="busy()" [value]="rememberedEmail()" />
            <p class="hint">We'll email you a 6-digit code to confirm it's yours.</p>

            @if (error(); as message) {
              <p class="error" role="alert">{{ message }}</p>
            }
            <button type="submit" [disabled]="busy()">{{ busy() ? 'Sending…' : 'Send code' }}</button>
            @if (checkingRobot()) { <p class="hint" role="status">Checking you're not a robot. This takes a moment…</p> }
            <button type="button" class="link" (click)="backToSignIn()" [disabled]="busy()">Already have an account? Sign in</button>
          </form>
        }

        @case ('signup-complete') {
          <span class="state-icon"><app-icon name="mail" [size]="24" /></span>
          <h1>Check your email</h1>
          <p class="muted">
            We sent a code to <strong>{{ rememberedEmail() }}</strong>. It expires in 10 minutes.
            If that address already has an account, the email says so instead.
          </p>
          <form (submit)="completeSignup($event, signupCode, signupPassword)" novalidate>
            <!-- Lets password managers save the new password under the right account. -->
            <input type="email" name="username" autocomplete="username" [value]="rememberedEmail()" hidden readonly />
            <label for="signup-code">Code</label>
            <input #signupCode id="signup-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6"
                   required autofocus [disabled]="busy()" />
            <label for="signup-password" [hidden]="!passwordOn()">Choose a password</label>
            <input #signupPassword id="signup-password" type="password" name="new-password" autocomplete="new-password"
                   [attr.minlength]="rules().minLength" [attr.maxlength]="rules().maxLength" required [disabled]="busy()" [hidden]="!passwordOn()"
                   aria-describedby="signup-password-rules" />
            @if (passwordOn()) {
              <div id="signup-password-rules"><app-password-meter [field]="signupPassword" [rules]="rules()" [email]="rememberedEmail()" [check]="checkPassword" /></div>
            } @else {
              <p class="hint">No password needed: you'll sign in with {{ passkeyOn() && emailCodeOn() ? 'a passkey or a code we email you' : emailCodeOn() ? 'a code we email you' : 'a passkey' }}.</p>
            }
            @if (error(); as message) {
              <p class="error" role="alert">{{ message }}</p>
            }
            <button type="submit" [disabled]="busy()">{{ busy() ? 'Creating your account…' : 'Create account' }}</button>
            <button type="button" class="link" (click)="startSignup(rememberedEmail())" [disabled]="busy()">Send a new code</button>
          </form>
        }

        @case ('reset-request') {
          <h1>Reset your password</h1>
          <p class="muted">We'll email you a 6-digit code.</p>
          <form (submit)="requestReset($event, resetEmail)" novalidate>
            <label for="reset-email">Email</label>
            <input #resetEmail id="reset-email" type="email" autocomplete="username" required maxlength="254"
                   autofocus [disabled]="busy()" [value]="rememberedEmail()" />
            @if (error(); as message) {
              <p class="error" role="alert">{{ message }}</p>
            }
            <button type="submit" [disabled]="busy()">{{ busy() ? 'Sending…' : 'Send code' }}</button>
            @if (checkingRobot()) { <p class="hint" role="status">Checking you're not a robot. This takes a moment…</p> }
            <button type="button" class="link" (click)="haveResetCode(resetEmail.value)" [disabled]="busy()">I already have a code</button>
            <button type="button" class="link" (click)="backToSignIn()" [disabled]="busy()">Back to sign in</button>
          </form>
        }

        @case ('reset-complete') {
          <span class="state-icon"><app-icon name="mail" [size]="24" /></span>
          @if (resetHaveCode()) {
            <h1>Enter your code</h1>
            <p class="muted">Use the 6-digit code from your password reset email. It works for {{ resetMinutes() }} minutes after it was sent.</p>
          } @else {
            <h1>Check your email</h1>
            <p class="muted">If <strong>{{ rememberedEmail() }}</strong> has an account, a code is on its way. It expires in {{ resetMinutes() }} minutes.</p>
          }
          <form (submit)="completeReset($event, code, newPassword)" novalidate>
            @if (resetHaveCode()) {
              <label for="reset-code-email">Email</label>
              <input #resetCodeEmail id="reset-code-email" type="email" autocomplete="username" required maxlength="254"
                     [disabled]="busy()" [value]="rememberedEmail()" (input)="rememberedEmail.set(resetCodeEmail.value)" />
            }
            <label for="code">Code</label>
            <input #code id="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6"
                   required autofocus [disabled]="busy()" />
            <label for="new-password">New password</label>
            <input #newPassword id="new-password" type="password" autocomplete="new-password" [attr.minlength]="rules().minLength"
                   [attr.maxlength]="rules().maxLength" required [disabled]="busy()" aria-describedby="new-password-rules" />
            <div id="new-password-rules"><app-password-meter [field]="newPassword" [rules]="rules()" [email]="rememberedEmail()" [check]="checkPassword" /></div>
            @if (error(); as message) {
              <p class="error" role="alert">{{ message }}</p>
            }
            <button type="submit" [disabled]="busy()">{{ busy() ? 'Saving…' : 'Set password and sign in' }}</button>
            <button type="button" class="link" (click)="startReset(resetCodeEmailValue())" [disabled]="busy()">Send a new code</button>
          </form>
        }

        @case ('mfa') {
          @if (mfaSetup()) {
            <span class="state-icon warn"><app-icon name="shield" [size]="24" /></span>
            <h1>Set up two-step verification</h1>
          } @else {
            <span class="state-icon"><app-icon name="shield" [size]="24" /></span>
            <h1>Two-step verification</h1>
          }
          @if (mfaMethod() === 'push') {
            @switch (pushState()) {
              @case ('waiting') {
                <p class="muted">Open the geeth.world authenticator app on your phone and tap this number:</p>
                <p class="push-number" aria-live="polite">{{ pushNumber() }}</p>
                <p class="muted" role="status">Waiting for your phone…</p>
              }
              @case ('denied') {
                <p class="error" role="alert">The sign-in was denied on your phone. If that wasn't you, someone may know your password: change it.</p>
                <button type="button" (click)="startPush()" [disabled]="busy()">Try again</button>
              }
              @case ('expired') {
                <p class="muted">The request timed out.</p>
                <button type="button" (click)="startPush()" [disabled]="busy()">Send it again</button>
              }
              @default {
                <p class="muted">We'll send a request to the authenticator app on your phone.</p>
                <button type="button" (click)="startPush()" [disabled]="busy()">Send request</button>
              }
            }
            @if (error(); as message) {
              <p class="error" role="alert">{{ message }}</p>
            }
            @if (mfaMethods().includes('totp')) {
              <button type="button" class="link" (click)="switchMfa('totp')" [disabled]="busy()">Use a code from the app instead</button>
            }
            @if (mfaMethods().includes('recovery')) {
              <button type="button" class="link" (click)="switchMfa('recovery')" [disabled]="busy()">Use a recovery code instead</button>
            }
          }
          @switch (mfaMethod()) {
            @case ('totp') { <p class="muted">Enter the 6-digit code from your authenticator app.</p> }
            @case ('recovery') { <p class="muted">Enter one of your recovery codes. Each one works once.</p> }
            @case ('email') {
              @if (mfaSentTo()) {
                <p class="muted">We emailed a 6-digit code to <strong>{{ mfaSentTo() }}</strong>.</p>
              } @else if (mfaSetup(); as kind) {
                <p class="muted">
                  <strong>{{ clientName() }}</strong> needs two-step verification, and you haven't set it up yet.
                  We'll confirm it's you with a code sent to <strong>{{ mfaEmailHint() }}</strong>,
                  then you'll {{ kind === 'security_key' ? 'add your security key' : 'set it up' }}.
                </p>
              } @else {
                <p class="muted">{{ clientName() }} needs a second step. We'll email you a 6-digit code.</p>
              }
            }
          }
          @if (mfaMethod() === 'push') {
            <!-- handled above -->
          } @else if (mfaMethod() === 'email' && !mfaSentTo()) {
            @if (error(); as message) {
              <p class="error" role="alert">{{ message }}</p>
            }
            <button type="button" (click)="sendMfaEmail()" [disabled]="busy()">{{ busy() ? 'Sending…' : mfaSetup() ? 'Send code' : 'Email me a code' }}</button>
          } @else {
            <form (submit)="submitMfa($event, mfaCode)" novalidate>
              <label for="mfa-code">{{ mfaMethod() === 'recovery' ? 'Recovery code' : 'Code' }}</label>
              <input #mfaCode id="mfa-code" [attr.inputmode]="mfaMethod() === 'recovery' ? 'text' : 'numeric'"
                     autocomplete="one-time-code" maxlength="20" required autofocus [disabled]="busy()" />
              @if (error(); as message) {
                <p class="error" role="alert">{{ message }}</p>
              }
              <button type="submit" [disabled]="busy()">{{ busy() ? 'Checking…' : 'Verify' }}</button>
            </form>
          }
          @if (mfaMethod() === 'totp' && mfaMethods().includes('recovery')) {
            <button type="button" class="link" (click)="switchMfa('recovery')" [disabled]="busy()">Use a recovery code instead</button>
          }
          @if (mfaMethod() === 'recovery' && mfaMethods().includes('totp')) {
            <button type="button" class="link" (click)="switchMfa('totp')" [disabled]="busy()">Use the authenticator app code instead</button>
          }
          @if (mfaMethod() !== 'push' && mfaMethods().includes('push')) {
            <button type="button" class="link" (click)="switchMfa('push')" [disabled]="busy()">Approve on your phone instead</button>
          }
        }

        @case ('enroll') {
          <span class="state-icon"><app-icon name="passkey" [size]="24" /></span>
          <h1>Sign in faster next time</h1>
          <p class="muted">
            Add a passkey to use your fingerprint, face or screen lock instead of a password.
            It can't be phished or guessed.
          </p>
          @if (error(); as message) {
            <p class="error" role="alert">{{ message }}</p>
          }
          <div class="actions">
            <button type="button" (click)="startEnrollment()" [disabled]="busy()">
              {{ busy() ? 'Sending a code…' : 'Add a passkey' }}
            </button>
            <button type="button" class="secondary" (click)="continueToApp()" [disabled]="busy()">Not now</button>
          </div>
        }

        @case ('setup') {
          <span class="state-icon warn"><app-icon name="shield" [size]="24" /></span>
          @if (setupMode() === 'required') {
            <h1>Set up two-step verification</h1>
            <p class="muted">
              <strong>{{ clientName() }}</strong> needs it before you continue. From now on, you'll confirm it's you with
              an authenticator app or a passkey.
            </p>
          } @else {
            <h1>Protect your account</h1>
            <p class="notice warn"><app-icon name="alert" [size]="18" /><span><strong>Two-step verification is not set up.</strong>
              Anyone who learns your password can sign in as you.</span></p>
            <p class="muted">Set up an authenticator app or a passkey now. It takes about a minute.</p>
          }
          @if (error(); as message) {
            <p class="error" role="alert">{{ message }}</p>
          }
          <div class="actions">
            @if (setupMethods().includes('totp')) {
              <button type="button" (click)="startTotpSetup()" [disabled]="busy()"><app-icon name="phone" />Set up an authenticator app</button>
            }
            @if (passkeys && setupMethods().includes('passkey')) {
              <button type="button" class="secondary" (click)="startPasskeySetup()" [disabled]="busy()"><app-icon name="passkey" />Add a passkey</button>
            }
            @if (setupMode() === 'offered') {
              <button type="button" class="link" (click)="continueToApp(true)" [disabled]="busy()">Later</button>
            }
          </div>
          @if (setupMode() === 'offered') {
            <p class="hint center">We'll remind you on this device in 7 days.</p>
          }
        }

        @case ('setup-totp') {
          @if (totpSetup(); as setup) {
            <span class="state-icon"><app-icon name="phone" [size]="24" /></span>
            <h1>Set up your authenticator app</h1>
            <p class="muted">Open an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…) and scan this code.</p>
            <div class="qr-box"><app-qr [text]="setup.otpauthUri" label="QR code for your authenticator app" /></div>
            <p class="hint">Can't scan? Choose “enter a setup key” in the app and type this key, or <a [href]="setup.otpauthUri">open it in the app</a> on this device.</p>
            <p class="key-line"><code class="key">{{ grouped(setup.secret) }}</code></p>
            <form (submit)="confirmTotpSetup($event, setupCode)" novalidate>
              <label for="setup-code">The 6-digit code the app shows</label>
              <input #setupCode id="setup-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6"
                     required autofocus [disabled]="busy()" />
              @if (error(); as message) {
                <p class="error" role="alert">{{ message }}</p>
              }
              <div class="actions">
                <button type="submit" [disabled]="busy()">{{ busy() ? 'Checking…' : 'Turn on' }}</button>
                <button type="button" class="secondary" (click)="backToSetup()" [disabled]="busy()">Back</button>
              </div>
            </form>
          }
        }

        @case ('setup-codes') {
          <span class="state-icon ok"><app-icon name="check" [size]="24" /></span>
          <h1>Two-step verification is on</h1>
          <p class="muted">Save these recovery codes somewhere safe, like a password manager. Each one signs you in once if you lose your phone.</p>
          <pre class="codes">{{ recoveryCodes().join('\n') }}</pre>
          @if (error(); as message) {
            <p class="error" role="alert">{{ message }}</p>
          }
          <div class="actions">
            <button type="button" (click)="continueToApp()" [disabled]="busy()">I've saved them. Continue to {{ clientName() }}</button>
            <button type="button" class="secondary" (click)="copyCodes()" [disabled]="busy()">{{ copied() ? 'Copied' : 'Copy codes' }}</button>
          </div>
        }

        @case ('enroll-key') {
          <span class="state-icon"><app-icon name="lock" [size]="24" /></span>
          <h1>Set up your security key</h1>
          <p class="muted">
            {{ clientName() || 'This app' }} needs a security key (such as a YubiKey) or a passkey that stays on
            this device (Windows Hello, Touch ID, a phone passkey that does not sync) for this step. You will
            use it whenever it asks for one.
          </p>
          @if (!passkeys) {
            <p class="error" role="alert">This browser can't create one. Open this page in an up-to-date browser.</p>
          }
          @if (error(); as message) {
            <p class="error" role="alert">{{ message }}</p>
          }
          <div class="actions">
            <button type="button" (click)="addSecurityKey()" [disabled]="busy() || !passkeys">
              {{ busy() ? 'Waiting for your key…' : 'Add security key' }}
            </button>
          </div>
        }

        @case ('enroll-code') {
          <span class="state-icon"><app-icon name="mail" [size]="24" /></span>
          <h1>Confirm it's you</h1>
          <p class="muted">We emailed a 6-digit code to <strong>{{ sentTo() }}</strong>. Enter it, then follow your device's prompt.</p>
          <form (submit)="confirmAndAddPasskey($event, confirmCode)" novalidate>
            <label for="confirm-code">Code</label>
            <input #confirmCode id="confirm-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}"
                   maxlength="6" required autofocus [disabled]="busy()" />
            @if (error(); as message) {
              <p class="error" role="alert">{{ message }}</p>
            }
            <div class="actions">
              <button type="submit" [disabled]="busy()">{{ busy() ? 'Waiting for your device…' : 'Confirm and add passkey' }}</button>
              @if (setupMode()) {
                <button type="button" class="secondary" (click)="backToSetup()" [disabled]="busy()">Back</button>
              } @else {
                <button type="button" class="secondary" (click)="continueToApp()" [disabled]="busy()">Not now</button>
              }
            </div>
          </form>
        }
      }
    </app-frame>
  `,
})
export class App {
  private readonly api = inject(LoginApi);
  protected readonly checkingRobot = this.api.checkingRobot;
  private readonly params = new URLSearchParams(window.location.search);
  private readonly tx = this.params.get('tx');
  private enrollToken: string | null = null;
  /** True once the email code is accepted, so a cancelled device prompt can be retried without a new code. */
  private confirmed = false;
  /** The passkey autofill request waiting in the background; aborted before any other prompt. */
  private autofill: AbortController | null = null;

  protected readonly passkeys = passkeysSupported();
  protected readonly messages = MESSAGES;
  protected readonly view = signal<View>('loading');
  protected readonly clientName = signal('');
  /** "Keep me signed in for N days": N when the app offers it, else null (no box). */
  protected readonly keepDays = signal<number | null>(null);
  protected readonly keepChecked = signal(false);
  /** The box's last state on its way to the server; every first step waits for it. */
  private keepSaved: Promise<unknown> = Promise.resolve();
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly rememberedEmail = signal('');
  /** "Create an account" is offered (the server allows self sign-up). */
  protected readonly signupEnabled = signal(false);
  /** The project's sign-in policy (GET /login/policy); null shows everything, as before. */
  protected readonly policy = signal<LoginPolicy | null>(null);
  protected readonly passwordOn = computed(() => this.policy()?.methods.password ?? true);
  protected readonly passkeyOn = computed(() => this.policy()?.methods.passkey ?? true);
  protected readonly emailCodeOn = computed(() => this.policy()?.methods.emailCode ?? false);
  protected readonly resetOn = computed(() => this.passwordOn() && (this.policy()?.passwordReset ?? true));
  protected readonly passkeyButton = computed(() => this.passkeys && this.passkeyOn());
  protected readonly rules = computed(() => this.policy()?.passwordRules ?? DEFAULT_RULES);
  /** How long an emailed reset code works (the project's policy). */
  protected readonly resetMinutes = computed(() => this.policy()?.resetCodeMinutes ?? 10);
  /** "I already have a code": the code step was opened without sending one, so it asks for the email too. */
  protected readonly resetHaveCode = signal(false);
  private readonly resetCodeEmail = viewChild<ElementRef<HTMLInputElement>>('resetCodeEmail');
  /** The live checklist's server check, for this sign-in (and the email typed on the page). */
  protected readonly checkPassword = passwordChecker(() => ({ tx: this.tx ?? '', email: this.rememberedEmail() }));
  protected readonly ruleHints = computed(() => {
    const hints = this.rules().hints;
    return hints.length ? hints : [`At least ${this.rules().minLength} characters.`, 'A few unrelated words make a strong one.'];
  });
  /** "90 days", from the rules' expiry line. */
  protected readonly expiryText = computed(() => /every (\d+ days)/.exec(this.ruleHints().join(' '))?.[1] ?? 'few months');
  protected readonly setupMethods = computed(() => this.policy()?.twoStep.setupMethods ?? ['totp', 'passkey']);
  /** The name typed on the sign-up form, kept for the second step. */
  protected readonly newName = signal('');
  protected readonly sentTo = signal('');
  protected readonly mfaMethods = signal<MfaMethod[]>([]);
  protected readonly mfaMethod = signal<MfaMethod>('totp');
  protected readonly mfaSentTo = signal('');
  /** Nothing is set up: the emailed code comes first, then this (explained before the email is sent). */
  protected readonly mfaSetup = signal<SetupKind | null>(null);
  protected readonly mfaEmailHint = signal('');
  /** Two-step set-up after signing in: offered (with "Later") or required by the app. */
  protected readonly setupMode = signal<MfaSetup | null>(null);
  protected readonly totpSetup = signal<{ secret: string; otpauthUri: string } | null>(null);
  protected readonly recoveryCodes = signal<string[]>([]);
  protected readonly copied = signal(false);
  protected readonly grouped = groupedKey;
  protected readonly pushNumber = signal(0);
  protected readonly pushState = signal<'idle' | 'waiting' | 'denied' | 'expired'>('idle');
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  /** The tenant's identity providers, shown as “Continue with …”. */
  protected readonly providers = signal<FederatedProvider[]>([]);
  /** The provider the typed email's domain signs in with (home-realm discovery). */
  protected readonly realm = signal<FederatedProvider | null>(null);
  protected readonly federatingTo = signal('');
  /** The email the realm was found for, and domains whose provider the person chose not to use this time. */
  private realmEmail = '';
  private readonly passwordDomains = new Set<string>();
  private realmTimer: ReturnType<typeof setTimeout> | null = null;
  private realmAsked = 0;

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    const federated = this.params.get('federated') === '1';
    const federatedError = this.params.get('federated_error');
    // Back from an identity provider: take the markers out of the address bar, so a reload starts clean.
    if (federated || federatedError) {
      history.replaceState(history.state, '', this.tx ? `${location.pathname}?tx=${encodeURIComponent(this.tx)}` : location.pathname);
    }
    if (federatedError === 'login_expired') return this.view.set('expired');
    if (!this.tx) {
      if (federatedError) this.error.set(FEDERATED_MESSAGES[federatedError] ?? MESSAGES.unknown);
      return this.view.set('no-transaction');
    }
    try {
      const [info, policy] = await Promise.all([this.api.transaction(this.tx), this.api.policy(this.tx)]);
      this.policy.set(policy);
      this.clientName.set(info.clientName);
      this.keepDays.set(info.keepSignedInDays);
      this.signupEnabled.set(info.signupEnabled);
      this.providers.set(info.providers);
      if (federated) return await this.finishFederated();
      // The app asked for the sign-up page ("Create account" in the app, prompt=create).
      if (info.signup) return this.view.set('signup');
      this.view.set('form');
      if (federatedError) this.error.set(FEDERATED_MESSAGES[federatedError] ?? MESSAGES.unknown);
      void this.startAutofill();
    } catch (err) {
      if (this.isExpired(err)) return;
      this.view.set('form');
      this.fail(err);
    }
  }

  // ------------------------------------------------------------------ passkeys

  /** Lets the browser suggest saved passkeys in the email field's autofill. */
  private async startAutofill(): Promise<void> {
    if (!this.tx || !this.passkeyOn() || !(await autofillSupported())) return;
    this.autofill = new AbortController();
    try {
      const options = await this.api.passkeyOptions(this.tx);
      const credential = await navigator.credentials.get({
        publicKey: toRequestOptions(options),
        mediation: 'conditional',
        signal: this.autofill.signal,
      });
      if (credential) await this.finishPasskey(credential as PublicKeyCredential);
    } catch (err) {
      // The server's answers are shown. The browser refusing a background request is not: the
      // person asked for nothing yet, and "Sign in with a passkey" reports it if they try.
      if (err instanceof LoginError) this.fail(err);
    }
  }

  private stopAutofill(): void {
    this.autofill?.abort();
    this.autofill = null;
  }

  protected async passkeyLogin(): Promise<void> {
    if (!this.tx) return;
    this.stopAutofill();
    await this.run(async () => {
      const options = await this.api.passkeyOptions(this.tx!);
      const credential = await navigator.credentials.get({ publicKey: toRequestOptions(options) });
      if (credential) await this.proceed(await this.api.passkeyLogin(this.tx!, credentialToJSON(credential as PublicKeyCredential)));
    });
  }

  private async finishPasskey(credential: PublicKeyCredential): Promise<void> {
    await this.run(async () => this.proceed(await this.api.passkeyLogin(this.tx!, credentialToJSON(credential))));
  }

  // ------------------------------------------------------------------ password

  protected async passwordLogin(event: Event, email: HTMLInputElement, password: HTMLInputElement): Promise<void> {
    event.preventDefault();
    if (!this.tx) return;
    const realm = this.realm();
    if (realm && email.value.trim()) return this.federate(realm, email.value.trim());
    if (email.value.trim() && !password.value && this.providers().length) {
      // Typed quickly and pressed Enter: the email's domain may have its own sign-in.
      const found = await this.lookUpRealm(email.value.trim());
      if (found) return this.federate(found, email.value.trim());
    }
    if (!email.value.trim() || !password.value) return this.error.set('Enter your email and password.');
    this.stopAutofill();
    this.rememberedEmail.set(email.value.trim());
    const ok = await this.run(async () => this.proceed(await this.api.passwordLogin(this.tx!, email.value.trim(), password.value)));
    if (!ok) {
      password.value = '';
      password.focus();
    }
  }

  // ------------------------------------------------------------------ emailed sign-in code

  /** Emails a one-time sign-in code (projects with emailed codes on). */
  protected async requestEmailCode(event: Event, email: HTMLInputElement): Promise<void> {
    event.preventDefault();
    if (!this.tx) return;
    if (!email.value.trim()) return this.error.set('Enter your email.');
    this.stopAutofill();
    this.rememberedEmail.set(email.value.trim());
    if (await this.run(() => this.api.requestEmailCode(this.tx!, email.value.trim()))) this.view.set('email-code');
  }

  protected async verifyEmailCode(event: Event, code: HTMLInputElement): Promise<void> {
    event.preventDefault();
    if (!this.tx) return;
    if (!/^\d{6}$/.test(code.value.trim())) return this.error.set('Enter the 6-digit code from the email.');
    const ok = await this.run(async () => this.proceed(await this.api.verifyEmailCode(this.tx!, this.rememberedEmail(), code.value.trim())));
    if (!ok) {
      code.value = '';
      code.focus();
    }
  }

  /** An expired password: the old one was right, so only the new one is asked for, then sign-in goes on. */
  protected async changeExpiredPassword(event: Event, password: HTMLInputElement): Promise<void> {
    event.preventDefault();
    if (!this.tx) return;
    if (!password.value) return this.error.set('Choose a new password.');
    const ok = await this.run(async () => this.proceed(await this.api.changeExpiredPassword(this.tx!, password.value)));
    if (!ok) password.focus();
  }

  // ------------------------------------------------------------------ identity providers

  protected providerIcon(p: FederatedProvider): IconName {
    return PROVIDER_ICONS[p.type];
  }

  /** Google and Microsoft get their own full-colour marks; other providers a plain icon. */
  protected brandOf(p: FederatedProvider): Brand | null {
    return p.type === 'oidc' ? null : p.type;
  }

  /** Off to the provider, through the auth server; it comes back here with ?federated=1 or an error. */
  protected federate(p: FederatedProvider, loginHint?: string): void {
    if (!this.tx || this.busy()) return;
    this.stopAutofill();
    if (this.realmTimer) clearTimeout(this.realmTimer);
    this.federatingTo.set(p.name);
    this.view.set('federating');
    // The realm's own button carries the email that found it, too.
    const hint = loginHint ?? (this.realm()?.id === p.id ? this.realmEmail : undefined);
    const tx = this.tx;
    void this.keepSaved.then(() => browser.assign(federatedStartUrl(tx, p.id, hint || undefined)));
  }

  /** The "Keep me signed in" box: its state goes to the auth server at once (the next step waits for it). */
  protected setKeep(checked: boolean): void {
    this.keepChecked.set(checked);
    if (!this.tx) return;
    this.keepSaved = this.api.keepSignedIn(this.tx, checked).catch(() => undefined);
  }

  /** Back from the provider: finish the first step here, so a second step or the app comes next. */
  private async finishFederated(): Promise<void> {
    this.federatingTo.set('');
    this.view.set('federating');
    const ok = await this.run(async () => this.proceed(await this.api.completeFederated(this.tx!)));
    if (!ok && this.view() === 'federating') this.view.set('form');
  }

  /** Home-realm discovery as the email is typed: waits for a pause, and only asks about complete addresses. */
  protected emailChanged(value: string): void {
    if (this.realmTimer) clearTimeout(this.realmTimer);
    const email = value.trim();
    if (this.realm() && domainOf(email) !== domainOf(this.realmEmail)) this.realm.set(null);
    if (!this.providers().length || !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) return;
    this.realmTimer = setTimeout(() => void this.lookUpRealm(email), 400);
  }

  private async lookUpRealm(email: string): Promise<FederatedProvider | null> {
    if (!this.tx || this.passwordDomains.has(domainOf(email))) return null;
    const asked = ++this.realmAsked;
    try {
      const provider = await this.api.discoverRealm(this.tx, email);
      if (asked !== this.realmAsked) return null;
      this.realmEmail = email;
      this.realm.set(provider);
      return provider;
    } catch (err) {
      // Discovery is a convenience: the password form keeps working without it.
      this.isExpired(err);
      return null;
    }
  }

  protected dismissRealm(): void {
    if (this.realmEmail) this.passwordDomains.add(domainOf(this.realmEmail));
    this.realm.set(null);
    this.error.set(null);
  }

  // ------------------------------------------------------------------ reset

  protected startReset(email: string): void {
    this.stopAutofill();
    this.rememberedEmail.set(email.trim());
    this.error.set(null);
    this.view.set('reset-request');
  }

  protected backToSignIn(): void {
    this.error.set(null);
    this.view.set('form');
  }

  protected async requestReset(event: Event, email: HTMLInputElement): Promise<void> {
    event.preventDefault();
    if (!this.tx) return;
    if (!email.value.trim()) return this.error.set('Enter your email.');
    this.rememberedEmail.set(email.value.trim());
    if (await this.run(() => this.api.requestPasswordReset(this.tx!, email.value.trim()))) {
      this.resetHaveCode.set(false);
      this.view.set('reset-complete');
    }
  }

  /**
   * "I already have a code": straight to the code and new password, without sending another code
   * (codes are keyed by project and email, so one from an earlier visit still works). The email
   * typed so far comes along, and the step asks for it.
   */
  protected haveResetCode(email: string): void {
    this.rememberedEmail.set(email.trim());
    this.error.set(null);
    this.resetHaveCode.set(true);
    this.view.set('reset-complete');
  }

  /** The email on the code step: as typed there when it asks for it, else the one the code went to. */
  protected resetCodeEmailValue(): string {
    return this.resetCodeEmail()?.nativeElement.value.trim() ?? this.rememberedEmail();
  }

  protected async completeReset(event: Event, code: HTMLInputElement, password: HTMLInputElement): Promise<void> {
    event.preventDefault();
    if (!this.tx) return;
    this.rememberedEmail.set(this.resetCodeEmailValue());
    if (!this.rememberedEmail()) return this.error.set('Enter your email.');
    if (!/^\d{6}$/.test(code.value.trim())) return this.error.set('Enter the 6-digit code from the email.');
    await this.run(async () =>
      this.proceed(await this.api.completePasswordReset(this.tx!, this.rememberedEmail(), code.value.trim(), password.value)));
  }

  // ------------------------------------------------------------------ sign-up

  protected startSignup(email: string): void {
    this.stopAutofill();
    this.rememberedEmail.set(email.trim());
    this.error.set(null);
    this.view.set('signup');
  }

  protected async requestSignup(event: Event, name: HTMLInputElement, email: HTMLInputElement): Promise<void> {
    event.preventDefault();
    if (!this.tx) return;
    if (!email.value.trim()) return this.error.set('Enter your email.');
    this.newName.set(name.value.trim());
    this.rememberedEmail.set(email.value.trim());
    if (await this.run(() => this.api.requestSignup(this.tx!, email.value.trim()))) this.view.set('signup-complete');
  }

  protected async completeSignup(event: Event, code: HTMLInputElement, password: HTMLInputElement): Promise<void> {
    event.preventDefault();
    if (!this.tx) return;
    if (!/^\d{6}$/.test(code.value.trim())) return this.error.set('Enter the 6-digit code from the email.');
    if (this.passwordOn() && !password.value) return this.error.set('Choose a password.');
    const ok = await this.run(async () => this.proceed(await this.api.completeSignup(this.tx!, {
      email: this.rememberedEmail(), code: code.value.trim(), password: this.passwordOn() ? password.value : null, name: this.newName(),
    })));
    if (!ok) password.focus();
  }

  // ------------------------------------------------------------------ second step

  protected switchMfa(method: MfaMethod): void {
    this.stopPolling();
    this.error.set(null);
    this.mfaMethod.set(method);
    if (method === 'push') void this.startPush();
  }

  /** Sends the approval to the phone, then checks every 2 seconds until it is answered or expires. */
  protected async startPush(): Promise<void> {
    if (!this.tx) return;
    this.stopPolling();
    const sent = await this.run(async () => this.pushNumber.set(await this.api.startPush(this.tx!)));
    if (!sent) return;
    this.pushState.set('waiting');
    const poll = async () => {
      if (this.mfaMethod() !== 'push' || this.view() !== 'mfa') return;
      try {
        const status = await this.api.pushStatus(this.tx!);
        if (status === 'approved') {
          await this.run(async () => this.proceed(await this.api.verifyMfa(this.tx!, 'push', '')));
          return;
        }
        if (status === 'denied' || status === 'expired') return this.pushState.set(status);
      } catch (err) {
        if (this.isExpired(err)) return;
      }
      this.pollTimer = setTimeout(poll, 2_000);
    };
    this.pollTimer = setTimeout(poll, 2_000);
  }

  private stopPolling(): void {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = null;
  }

  protected async sendMfaEmail(): Promise<void> {
    if (!this.tx) return;
    await this.run(async () => this.mfaSentTo.set(await this.api.sendMfaEmail(this.tx!)));
  }

  protected async submitMfa(event: Event, code: HTMLInputElement): Promise<void> {
    event.preventDefault();
    if (!this.tx) return;
    const value = code.value.trim();
    if (!value) return this.error.set('Enter the code.');
    const ok = await this.run(async () => this.proceed(await this.api.verifyMfa(this.tx!, this.mfaMethod(), value)));
    if (!ok) {
      code.value = '';
      code.focus();
    }
  }

  // ------------------------------------------------------------------ enrollment

  private async proceed(outcome: LoginOutcome): Promise<void> {
    if ('redirectTo' in outcome) return this.leave(outcome.redirectTo);
    if ('passwordExpired' in outcome) {
      this.error.set(null);
      return this.view.set('password-expired');
    }
    if ('mfa' in outcome) {
      this.mfaMethods.set(outcome.mfa);
      this.mfaMethod.set(outcome.mfa[0] ?? 'email');
      this.mfaSentTo.set('');
      this.mfaSetup.set(outcome.setupRequired ?? null);
      this.mfaEmailHint.set(outcome.emailHint ?? '');
      this.pushState.set('idle');
      this.error.set(null);
      this.view.set('mfa');
      // Phone approval first: send it straight away, after the current action finishes.
      if (this.mfaMethod() === 'push') setTimeout(() => void this.startPush());
      return;
    }
    this.enrollToken = outcome.enrollToken;
    this.confirmed = false;
    this.error.set(null);
    // A security-key-only app: no way around adding the key (the sign-in already had two factors).
    if (outcome.deviceKeyRequired) return this.view.set('enroll-key');
    // Two-step set-up: an authenticator app works in any browser, so this is shown even without passkeys.
    this.setupMode.set(outcome.setup ?? null);
    if (outcome.setup) return this.view.set('setup');
    // Without passkey support there is nothing to offer: go straight back to the app, as part of
    // the current action (continueToApp() would find the page busy with it and do nothing).
    if (!this.passkeys) return this.leave(await this.api.continueToApp(outcome.enrollToken));
    this.view.set('enroll');
  }

  /** A passkey only counts as two factors when added after an email code proves it's the account owner. */
  protected async startEnrollment(): Promise<void> {
    if (!this.enrollToken) return;
    if (await this.run(async () => this.sentTo.set(await this.api.sendConfirmCode(this.enrollToken!)))) this.view.set('enroll-code');
  }

  protected async confirmAndAddPasskey(event: Event, code: HTMLInputElement): Promise<void> {
    event.preventDefault();
    if (!this.enrollToken) return;
    if (!this.confirmed && !/^\d{6}$/.test(code.value.trim())) return this.error.set('Enter the 6-digit code from the email.');
    await this.run(async () => {
      if (!this.confirmed) {
        await this.api.verifyConfirmCode(this.enrollToken!, code.value.trim());
        this.confirmed = true;
      }
      await this.registerAndLeave();
    }, this.setupMode() ? 'Passkey not added. Try again or go back.' : 'Passkey not added. Try again or choose “Not now”.');
  }

  /** The required first security key: two factors are done, so no email confirmation is needed. */
  protected async addSecurityKey(): Promise<void> {
    if (!this.enrollToken) return;
    await this.run(() => this.registerAndLeave(), 'Security key not added. Try again.');
  }

  /** Asks the device for a new passkey, saves it and goes back to the app (stays put if the device returns none). */
  private async registerAndLeave(): Promise<void> {
    const options = await this.api.registerOptions(this.enrollToken!);
    const credential = await navigator.credentials.create({ publicKey: toCreationOptions(options) });
    if (!credential) return;
    await this.api.register(this.enrollToken!, credentialToJSON(credential as PublicKeyCredential));
    this.leave(await this.api.continueToApp(this.enrollToken!));
  }

  /** Back to the app: "Not now", "Later" (`later`, remembered by the server), or after the recovery codes. */
  protected async continueToApp(later = false): Promise<void> {
    if (!this.enrollToken) return;
    await this.run(async () => this.leave(await this.api.continueToApp(this.enrollToken!, { later })));
  }

  // ------------------------------------------------------------------ two-step set-up

  protected async startTotpSetup(): Promise<void> {
    if (!this.enrollToken) return;
    if (await this.run(async () => this.totpSetup.set(await this.api.setupTotp(this.enrollToken!)))) this.view.set('setup-totp');
  }

  protected async confirmTotpSetup(event: Event, code: HTMLInputElement): Promise<void> {
    event.preventDefault();
    if (!this.enrollToken) return;
    const value = code.value.trim();
    if (!/^\d{6}$/.test(value)) return this.error.set('Enter the 6-digit code from the app.');
    let wrong = false;
    const ok = await this.run(async () => {
      try {
        this.recoveryCodes.set(await this.api.confirmTotpSetup(this.enrollToken!, value));
      } catch (err) {
        if (!(err instanceof LoginError && err.code === 'invalid_code')) throw err;
        wrong = true;
      }
    });
    if (wrong) {
      this.error.set(WRONG_APP_CODE);
      code.value = '';
      code.focus();
    } else if (ok) {
      this.copied.set(false);
      this.view.set('setup-codes');
    } else if (this.error() === MESSAGES.setup_expired) {
      this.view.set('setup');
    }
  }

  /**
   * An app that requires set-up: the emailed code already proved the inbox, so the passkey is
   * added straight away. Offered set-up confirms an emailed code first, so the passkey counts as two factors.
   */
  protected async startPasskeySetup(): Promise<void> {
    if (this.setupMode() !== 'required') return this.startEnrollment();
    if (!this.enrollToken) return;
    await this.run(() => this.registerAndLeave(), 'Passkey not added. Try again, or set up an authenticator app.');
  }

  protected backToSetup(): void {
    this.error.set(null);
    this.view.set('setup');
  }

  protected copyCodes(): void {
    void navigator.clipboard?.writeText(this.recoveryCodes().join('\n'));
    this.copied.set(true);
  }

  // ------------------------------------------------------------------ helpers

  /**
   * Runs one user action: busy state, cleared errors, and consistent error handling.
   * Returns true when the action finished without an error.
   */
  private async run(action: () => Promise<unknown>, cancelledMessage?: string): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.keepSaved;
      await action();
      return true;
    } catch (err) {
      if (wasCancelled(err)) {
        if (cancelledMessage) this.error.set(cancelledMessage);
      } else if (!this.isExpired(err)) {
        this.fail(err);
      }
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  private isExpired(err: unknown): boolean {
    if (err instanceof LoginError && err.code === 'login_expired') {
      this.view.set('expired');
      return true;
    }
    return false;
  }

  private leave(url: string): void {
    this.view.set('redirecting');
    browser.assign(url);
  }

  private fail(err: unknown): void {
    // After a reset or sign-up code, the second step must start from the password: back to the form.
    if (err instanceof LoginError && err.code === 'second_factor_required') this.view.set('form');
    if (err instanceof LoginError) this.error.set(err.code === 'weak_password' && err.description ? err.description : MESSAGES[err.code]);
    else this.error.set(MESSAGES.unknown);
  }
}
