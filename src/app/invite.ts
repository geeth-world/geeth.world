import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  acceptInvitation, invitationPolicy, isInvalidInvitation, lookupInvitation, tokenFromHash, type Invitation, type InviteOutcome,
} from './invite-api';
import { LoginApi, LoginError, parseRules, passwordChecker, type LoginErrorCode, type LoginPolicy } from './login-api';
import { PasswordMeter } from './ui/password-meter';
import { Frame } from './ui/frame';
import { Icon } from './ui/icon';
import { credentialToJSON, passkeysSupported, toCreationOptions, wasCancelled } from './webauthn';

type View = 'loading' | 'invalid' | 'unreachable' | 'form' | 'enroll' | 'enroll-code' | 'done' | 'redirecting';

const MESSAGES: Partial<Record<LoginErrorCode, string>> = {
  too_many_attempts: 'Too many attempts. Wait 15 minutes, then try again.',
  invalid_code: 'That code is wrong or has expired. Request a new one.',
  weak_password: 'Choose a stronger password.',
  passkey_exists: 'This passkey is already saved.',
  login_expired: 'This step timed out. Your account is ready: sign in through any app that uses geeth.world.',
  invitations_closed: "This project isn't accepting new people right now. Ask the person who invited you.",
  network: "Can't reach geeth.world. Check your connection and try again.",
};
const UNKNOWN = 'Something went wrong. Try again.';

/** Leaving the page goes through here, so specs can watch it instead of navigating jsdom. */
export const inviteBrowser = {
  assign: (url: string) => window.location.assign(url),
};

/**
 * geeth.world/invite#<token>: someone an administrator invited sets a password to activate their
 * account, then gets the same passkey offer as after a password sign-in, then lands on their
 * account page. The token stays in the fragment, so it never reaches a server log.
 */
@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Frame, Icon, PasswordMeter],
  template: `
    <app-frame>
      @switch (view()) {
        @case ('loading') {
          <div class="state"><span class="spinner" aria-hidden="true"></span><p class="muted" role="status">Checking your invitation…</p></div>
        }
        @case ('invalid') {
          <span class="state-icon warn"><app-icon name="mail" [size]="24" /></span>
          <h1>This invitation can't be used</h1>
          <p class="muted">
            The link may have expired, been used already, or been withdrawn. Ask the person who invited you to send a new invitation.
          </p>
          <p class="hint">Already set up your account? Sign in through any app that uses geeth.world.</p>
        }
        @case ('unreachable') {
          <span class="state-icon warn"><app-icon name="alert" [size]="24" /></span>
          <h1>Can't check your invitation</h1>
          @if (error(); as message) { <p class="error" role="alert">{{ message }}</p> }
          <div class="actions"><button type="button" (click)="retry()">Try again</button></div>
        }
        @case ('form') {
          @if (invitation(); as inv) {
            <p class="eyebrow">Invitation</p>
            <h1>Join {{ inv.tenantName }}</h1>
            @if (passwordOn()) {
              <p class="muted">You've been invited to geeth.world as <strong>{{ inv.email }}</strong>. Choose a password to activate your account.</p>
            } @else {
              <p class="muted">You've been invited to geeth.world as <strong>{{ inv.email }}</strong>. No password needed: you'll sign in with
                {{ policy()?.methods?.emailCode ? 'a code we email you' : 'a passkey' }}.</p>
            }
            <form (submit)="accept($event, password, confirmPassword)" novalidate>
              <!-- Lets password managers save the new password under the right account. -->
              <input type="email" name="username" autocomplete="username" [value]="inv.email" hidden readonly />
              <label for="invite-password" [hidden]="!passwordOn()">Choose a password</label>
              <input #password id="invite-password" type="password" name="new-password" autocomplete="new-password"
                     [attr.minlength]="minLength()" [attr.maxlength]="maxLength()" required autofocus [disabled]="busy()" [hidden]="!passwordOn()"
                     aria-describedby="invite-password-rules" />
              @if (passwordOn()) {
                <div id="invite-password-rules"><app-password-meter [field]="password" [rules]="rules()" [email]="inv.email" [check]="checkPassword" /></div>
              }
              <label for="invite-confirm" [hidden]="!passwordOn()">Type it again</label>
              <input #confirmPassword id="invite-confirm" type="password" name="confirm-password" autocomplete="new-password"
                     [attr.maxlength]="maxLength()" required [disabled]="busy()" [hidden]="!passwordOn()" />
              @if (error(); as message) {
                <p class="error" role="alert">{{ message }}</p>
              }
              <button type="submit" [disabled]="busy()">{{ busy() ? 'Activating your account…' : passwordOn() ? 'Create account' : 'Activate my account' }}</button>
            </form>
            <p class="hint">This invitation expires {{ expires(inv.expiresAt) }}.</p>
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
        @case ('done') {
          <span class="state-icon ok"><app-icon name="check" [size]="24" /></span>
          <h1>Your account is ready</h1>
          <p class="muted">Sign in through any app that uses geeth.world with {{ invitation()?.email }}{{ passwordOn() ? ' and your new password' : '' }}.</p>
        }
        @case ('redirecting') {
          <div class="state"><span class="spinner" aria-hidden="true"></span><p class="muted" role="status">Opening your account…</p></div>
        }
      }
    </app-frame>
  `,
})
export class InvitePage {
  private readonly api = inject(LoginApi);
  private readonly token = tokenFromHash(window.location.hash);
  private enrollToken: string | null = null;
  /** True once the email code is accepted, so a cancelled device prompt can be retried without a new code. */
  private confirmed = false;

  protected readonly passkeys = passkeysSupported();
  protected readonly view = signal<View>('loading');
  protected readonly invitation = signal<Invitation | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly sentTo = signal('');
  /** The project's sign-in policy (methods and password rules); null asks for a password, as before. */
  protected readonly policy = signal<LoginPolicy | null>(null);
  protected readonly passwordOn = computed(() => this.policy()?.methods.password ?? true);
  protected readonly rules = computed(() => this.policy()?.passwordRules ?? parseRules({}));
  protected readonly minLength = computed(() => this.policy()?.passwordRules.minLength ?? 10);
  protected readonly maxLength = computed(() => this.policy()?.passwordRules.maxLength ?? 1024);
  protected readonly expires = (iso: string) => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? 'soon' : `on ${date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`;
  };

  /** The live checklist's server check, for this invitation. */
  protected readonly checkPassword = passwordChecker(() => ({ invitation: this.token ?? '' }));

  constructor() {
    // The token is a secret: take it out of the address bar (and so out of history and bookmarks).
    if (window.location.hash) history.replaceState(null, '', window.location.pathname + window.location.search);
    void this.load();
  }

  private async load(): Promise<void> {
    if (!this.token) return this.view.set('invalid');
    try {
      const [invitation, policy] = await Promise.all([lookupInvitation(this.token), invitationPolicy(this.token)]);
      this.invitation.set(invitation);
      this.policy.set(policy);
      this.view.set('form');
    } catch (err) {
      if (isInvalidInvitation(err)) return this.view.set('invalid');
      this.fail(err);
      this.view.set('unreachable');
    }
  }

  protected retry(): void {
    this.error.set(null);
    this.view.set('loading');
    void this.load();
  }

  protected async accept(event: Event, password: HTMLInputElement, confirm: HTMLInputElement): Promise<void> {
    event.preventDefault();
    if (!this.token) return;
    const withPassword = this.passwordOn();
    if (withPassword && password.value.length < this.minLength()) return this.error.set(`Use at least ${this.minLength()} characters.`);
    if (withPassword && password.value !== confirm.value) return this.error.set("The passwords don't match.");
    await this.run(async () => {
      try {
        await this.proceed(await acceptInvitation(this.token!, withPassword ? password.value : null));
      } catch (err) {
        if (isInvalidInvitation(err)) {
          this.view.set('invalid');
          return;
        }
        // The account is already active (the passkey step failed to start): say so rather than offer the form again.
        if (this.enrollToken) {
          this.view.set('done');
          return;
        }
        throw err;
      }
    });
  }

  private async proceed(outcome: InviteOutcome): Promise<void> {
    if ('redirectTo' in outcome) return this.leave(outcome.redirectTo);
    if ('signInLater' in outcome) return this.view.set('done');
    this.enrollToken = outcome.enrollToken;
    this.confirmed = false;
    // Without passkey support there is nothing to offer: straight on to the account page.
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
      const options = await this.api.registerOptions(this.enrollToken!);
      const credential = await navigator.credentials.create({ publicKey: toCreationOptions(options) });
      if (!credential) return;
      await this.api.register(this.enrollToken!, credentialToJSON(credential as PublicKeyCredential));
      this.leave(await this.api.continueToApp(this.enrollToken!));
    }, 'Passkey not added. Try again or choose “Not now”.');
  }

  protected async skipEnrollment(): Promise<void> {
    if (!this.enrollToken) return;
    await this.run(async () => this.leave(await this.api.continueToApp(this.enrollToken!)));
  }

  /** One user action: busy state, cleared errors, consistent error handling. True when it finished without an error. */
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
      } else {
        this.fail(err);
      }
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  private leave(url: string): void {
    this.view.set('redirecting');
    inviteBrowser.assign(url);
  }

  private fail(err: unknown): void {
    if (err instanceof LoginError && err.code === 'login_expired') {
      this.view.set('done');
      return;
    }
    if (err instanceof LoginError) {
      this.error.set(err.code === 'weak_password' && err.description ? err.description : MESSAGES[err.code] ?? err.description ?? UNKNOWN);
    } else {
      this.error.set(UNKNOWN);
    }
  }
}
