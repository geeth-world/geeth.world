import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Frame } from './ui/frame';
import { Icon } from './ui/icon';
import { LoginApi, LoginError, type LoginErrorCode, type LoginOutcome, type MfaMethod } from './login-api';
import {
  autofillSupported, credentialToJSON, passkeysSupported, toCreationOptions, toRequestOptions, wasCancelled,
} from './webauthn';

type View =
  | 'loading'
  | 'form'
  | 'reset-request'
  | 'reset-complete'
  | 'signup'
  | 'signup-complete'
  | 'enroll'
  | 'enroll-code'
  | 'enroll-key'
  | 'mfa'
  | 'redirecting'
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
  network: "Can't reach geeth.world. Check your connection and try again.",
  unknown: 'Something went wrong. Try again.',
};

/** Leaving the page goes through here, so specs can watch it instead of navigating jsdom. */
export const browser = {
  assign: (url: string) => window.location.assign(url),
};

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Frame, Icon],
  template: `
    <app-frame>

      @switch (view()) {
        @case ('loading') {
          <div class="state"><span class="spinner" aria-hidden="true"></span><p class="muted" role="status">Loading…</p></div>
        }
        @case ('no-transaction') {
          <span class="state-icon"><app-icon name="arrow" [size]="24" /></span>
          <h1>Nothing to sign in to</h1>
          <p class="muted">Open the app you want to use and choose “Sign in”.</p>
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

          @if (passkeys) {
            <button type="button" class="secondary with-icon" (click)="passkeyLogin()" [disabled]="busy()"><app-icon name="passkey" />Sign in with a passkey</button>
            <p class="divider"><span>or use your password</span></p>
          }

          <form (submit)="passwordLogin($event, email, password)" novalidate>
            <label for="email">Email</label>
            <input #email id="email" type="email" name="username" autocomplete="username webauthn"
                   required maxlength="254" autofocus [disabled]="busy()" [value]="rememberedEmail()" />

            <div class="label-row">
              <label for="password">Password</label>
              <button type="button" class="link" (click)="startReset(email.value)" [disabled]="busy()">Forgot password?</button>
            </div>
            <input #password id="password" type="password" name="password" autocomplete="current-password"
                   required maxlength="1024" [disabled]="busy()" />

            @if (error(); as message) {
              <p class="error" role="alert">{{ message }}</p>
            }

            <button type="submit" [disabled]="busy()">{{ busy() ? 'Signing in…' : 'Sign in' }}</button>
            @if (checkingRobot()) { <p class="hint" role="status">Checking you're not a robot. This takes a moment…</p> }
            @if (signupEnabled()) {
              <p class="switch"><button type="button" class="link" (click)="startSignup(email.value)" [disabled]="busy()">New here? Create an account</button></p>
            }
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
            <label for="signup-password">Choose a password</label>
            <input #signupPassword id="signup-password" type="password" name="new-password" autocomplete="new-password"
                   minlength="10" maxlength="1024" required [disabled]="busy()" />
            <p class="hint">At least 10 characters. A few unrelated words make a strong one.</p>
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
            <button type="button" class="link" (click)="backToSignIn()" [disabled]="busy()">Back to sign in</button>
          </form>
        }

        @case ('reset-complete') {
          <span class="state-icon"><app-icon name="mail" [size]="24" /></span>
          <h1>Check your email</h1>
          <p class="muted">If <strong>{{ rememberedEmail() }}</strong> has an account, a code is on its way. It expires in 10 minutes.</p>
          <form (submit)="completeReset($event, code, newPassword)" novalidate>
            <label for="code">Code</label>
            <input #code id="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6"
                   required autofocus [disabled]="busy()" />
            <label for="new-password">New password</label>
            <input #newPassword id="new-password" type="password" autocomplete="new-password" minlength="10"
                   maxlength="1024" required [disabled]="busy()" />
            <p class="hint">At least 10 characters. A few unrelated words make a strong one.</p>
            @if (error(); as message) {
              <p class="error" role="alert">{{ message }}</p>
            }
            <button type="submit" [disabled]="busy()">{{ busy() ? 'Saving…' : 'Set password and sign in' }}</button>
            <button type="button" class="link" (click)="startReset(rememberedEmail())" [disabled]="busy()">Send a new code</button>
          </form>
        }

        @case ('mfa') {
          <span class="state-icon"><app-icon name="shield" [size]="24" /></span>
          <h1>Two-step verification</h1>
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
            <button type="button" (click)="sendMfaEmail()" [disabled]="busy()">{{ busy() ? 'Sending…' : 'Email me a code' }}</button>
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
            <button type="button" class="secondary" (click)="skipEnrollment()" [disabled]="busy()">Not now</button>
          </div>
        }

        @case ('enroll-key') {
          <span class="state-icon"><app-icon name="lock" [size]="24" /></span>
          <h1>Set up your security key</h1>
          <p class="muted">
            This app only accepts a security key (such as a YubiKey) or a passkey that stays on this
            device (Windows Hello, Touch ID, a phone passkey that does not sync). You will use it every
            time you sign in here.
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
              <button type="button" class="secondary" (click)="skipEnrollment()" [disabled]="busy()">Not now</button>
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
  private readonly tx = new URLSearchParams(window.location.search).get('tx');
  private enrollToken: string | null = null;
  /** True once the email code is accepted, so a cancelled device prompt can be retried without a new code. */
  private confirmed = false;
  /** The passkey autofill request waiting in the background; aborted before any other prompt. */
  private autofill: AbortController | null = null;

  protected readonly passkeys = passkeysSupported();
  protected readonly messages = MESSAGES;
  protected readonly view = signal<View>('loading');
  protected readonly clientName = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly rememberedEmail = signal('');
  /** "Create an account" is offered (the server allows self sign-up). */
  protected readonly signupEnabled = signal(false);
  /** The name typed on the sign-up form, kept for the second step. */
  protected readonly newName = signal('');
  protected readonly sentTo = signal('');
  protected readonly mfaMethods = signal<MfaMethod[]>([]);
  protected readonly mfaMethod = signal<MfaMethod>('totp');
  protected readonly mfaSentTo = signal('');
  protected readonly pushNumber = signal(0);
  protected readonly pushState = signal<'idle' | 'waiting' | 'denied' | 'expired'>('idle');
  private pollTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    if (!this.tx) return this.view.set('no-transaction');
    try {
      const info = await this.api.transaction(this.tx);
      this.clientName.set(info.clientName);
      this.signupEnabled.set(info.signupEnabled);
      // The app asked for the sign-up page ("Create account" in the app, prompt=create).
      if (info.signup) return this.view.set('signup');
      this.view.set('form');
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
    if (!this.tx || !(await autofillSupported())) return;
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
    if (!email.value.trim() || !password.value) return this.error.set('Enter your email and password.');
    this.stopAutofill();
    this.rememberedEmail.set(email.value.trim());
    const ok = await this.run(async () => this.proceed(await this.api.passwordLogin(this.tx!, email.value.trim(), password.value)));
    if (!ok) {
      password.value = '';
      password.focus();
    }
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
    if (await this.run(() => this.api.requestPasswordReset(this.tx!, email.value.trim()))) this.view.set('reset-complete');
  }

  protected async completeReset(event: Event, code: HTMLInputElement, password: HTMLInputElement): Promise<void> {
    event.preventDefault();
    if (!this.tx) return;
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
    if (!password.value) return this.error.set('Choose a password.');
    const ok = await this.run(async () => this.proceed(await this.api.completeSignup(this.tx!, {
      email: this.rememberedEmail(), code: code.value.trim(), password: password.value, name: this.newName(),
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
    if ('mfa' in outcome) {
      this.mfaMethods.set(outcome.mfa);
      this.mfaMethod.set(outcome.mfa[0] ?? 'email');
      this.mfaSentTo.set('');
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
    // Without passkey support there is nothing to offer: go straight back to the app, as part of
    // the current action (skipEnrollment() would find the page busy with it and do nothing).
    if (!this.passkeys) return this.leave(await this.api.continueToApp(outcome.enrollToken));
    this.error.set(null);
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
      const options = await this.api.registerOptions(this.enrollToken!);
      const credential = await navigator.credentials.create({ publicKey: toCreationOptions(options) });
      if (!credential) return;
      await this.api.register(this.enrollToken!, credentialToJSON(credential as PublicKeyCredential));
      this.leave(await this.api.continueToApp(this.enrollToken!));
    }, 'Passkey not added. Try again or choose “Not now”.');
  }

  /** The required first security key: two factors are done, so no email confirmation is needed. */
  protected async addSecurityKey(): Promise<void> {
    if (!this.enrollToken) return;
    await this.run(async () => {
      const options = await this.api.registerOptions(this.enrollToken!);
      const credential = await navigator.credentials.create({ publicKey: toCreationOptions(options) });
      if (!credential) return;
      await this.api.register(this.enrollToken!, credentialToJSON(credential as PublicKeyCredential));
      this.leave(await this.api.continueToApp(this.enrollToken!));
    }, 'Security key not added. Try again.');
  }

  protected async skipEnrollment(): Promise<void> {
    if (!this.enrollToken) return;
    await this.run(async () => this.leave(await this.api.continueToApp(this.enrollToken!)));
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
