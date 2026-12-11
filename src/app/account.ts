import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { apiCall, apiPost, LoginError, parsePolicy, passwordChecker, type LoginPolicy } from './login-api';
import { PasswordMeter } from './ui/password-meter';
import { groupedKey } from './qr';
import { Frame } from './ui/frame';
import { Icon } from './ui/icon';
import { QrCode } from './ui/qr-code';
import { MyApps } from './my-apps';
import { browser, signOutOfApps } from './apps-api';

interface AccountSession {
  id: string;
  current: boolean;
  device: string;
  ip: string | null;
  signed_in_at: string;
  last_active_at: string;
  strong: boolean;
}

interface AccountPasskey {
  id: string;
  name: string;
  synced: boolean;
  created_at: string;
  last_used_at: string | null;
}

interface Overview {
  user: { email: string; name: string | null; email_verified: boolean };
  mfa: { totp: boolean; recovery_codes_left: number };
  authenticators: { id: string; name: string; paired_at: string; last_used_at: string | null }[];
  sessions: AccountSession[];
  passkeys: AccountPasskey[];
  /** Set when Geeth LLC support is signed in as this person ("sign in as"): read-only, ends at `ends_at`. */
  impersonation?: { actor_name: string | null; actor_email: string; ends_at: string } | null;
}

/** GET /account/identity */
interface IdentityStatus {
  status: 'none' | 'pending' | 'verified' | 'rejected';
  submitted_at?: string | null;
  verified_at?: string | null;
  decided_at?: string | null;
  reason?: string | null;
  document_type?: string | null;
  country?: string | null;
}

/** GET /account/policy: the project's sign-in policy, and this account's password. */
interface AccountPolicy {
  policy: LoginPolicy;
  password: { set: boolean; changedAt: string | null; expiresAt: string | null };
}

const DOCUMENTS: Record<string, string> = { passport: 'passport', driver_license: "driver's licence", id_card: 'ID card' };

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/**
 * geeth.world/account?tenant=<slug>: where you are signed in and which passkeys you have.
 * Everything here acts through the SSO session cookie; there is no token in the page.
 */
@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Frame, Icon, MyApps, QrCode, PasswordMeter],
  template: `
    <app-frame layout="page">
      @if (state() === 'loading') {
        <section class="panel"><div class="state"><span class="spinner" aria-hidden="true"></span><p class="muted" role="status">Loading…</p></div></section>
      } @else if (state() === 'signed-out') {
        <section class="panel narrow">
          <span class="state-icon"><app-icon name="lock" [size]="24" /></span>
          <h1>Your account</h1>
          <p class="muted">You're not signed in here. Sign in through any app that uses geeth.world, then come back.</p>
        </section>
      } @else if (state() === 'deleted') {
        <section class="panel narrow">
          <span class="state-icon"><app-icon name="check" [size]="24" /></span>
          <h1>Your account was deleted</h1>
          <p class="muted">Your account and everything stored with it are gone, and you were signed out everywhere. You can close this page.</p>
        </section>
      } @else if (overview(); as data) {
        <header class="profile">
          <span class="avatar" aria-hidden="true">{{ initials(data.user) }}</span>
          <div class="profile-text">
            <h1>Your account</h1>
            <p class="muted">{{ data.user.email }}@if (!data.user.email_verified) { · email not verified yet }</p>
          </div>
        </header>

        @if (data.impersonation; as imp) {
          <div class="notice warn support-banner" role="status">
            <app-icon name="shield" [size]="18" />
            <span><strong>Geeth LLC support ({{ imp.actor_name || imp.actor_email }}) is signed in as this user.</strong>
              They can look, not change anything here. This ends by {{ when(imp.ends_at) }}.</span>
            <button type="button" class="secondary small" (click)="endSupport()" [disabled]="busy()">End now</button>
          </div>
        }
        @if (error(); as message) {
          <p class="error banner" role="alert">{{ message }}</p>
        }
        @if (welcome) {
          <p class="notice ok" role="status"><app-icon name="check" [size]="18" /><span><strong>Your account is ready.</strong>
            @if (!data.mfa.totp && !data.authenticators.length) { Protect it with two-step verification below: an authenticator app or a paired phone. }</span></p>
        }

        <app-my-apps [tenant]="tenant" />

        <section class="panel">
          <header class="panel-head">
            <span class="tile"><app-icon name="devices" /></span>
            <div><h2>Where you're signed in</h2><p class="panel-sub">Browsers and devices with access to your account.</p></div>
          </header>
          <ul class="list">
            @for (s of data.sessions; track s.id) {
              <li>
                <div>
                  <strong>{{ s.device }}</strong>
                  @if (s.current) { <span class="badge accent">This device</span> }
                  <p class="meta">Signed in {{ when(s.signed_in_at) }} · active {{ when(s.last_active_at) }}@if (s.ip) { · {{ s.ip }} }</p>
                </div>
                <button type="button" class="secondary small" (click)="signOut(s)" [disabled]="busy()">Sign out</button>
              </li>
            }
          </ul>
        </section>

        @if (accountPolicy(); as ap) {
          @if (ap.policy.methods.password) {
            <section class="panel">
              <header class="panel-head">
                <span class="tile"><app-icon name="lock" /></span>
                <div><h2>Password</h2><p class="panel-sub">Used with your email address to sign in.</p></div>
              </header>
              @if (passwordSaved()) {
                <p class="notice ok" role="status"><app-icon name="check" [size]="18" /><span>Password changed. Your other devices were signed out.</span></p>
              }
              @if (ap.password.set) {
                <p class="meta">@if (ap.password.changedAt) { Last changed {{ when(ap.password.changedAt) }}. }@if (ap.password.expiresAt) { Expires {{ when(ap.password.expiresAt) }}. }</p>
              } @else {
                <p class="muted">You don't have a password yet. You can add one to sign in with your email and a password.</p>
              }
              <form (submit)="changePassword($event, currentPassword, nextPassword)" novalidate>
                <input type="email" name="username" autocomplete="username" [value]="data.user.email" hidden readonly />
                <label for="current-password" [hidden]="!ap.password.set">Current password</label>
                <input #currentPassword id="current-password" type="password" autocomplete="current-password" maxlength="1024" required
                  [disabled]="busy()" [hidden]="!ap.password.set" />
                <label for="next-password">{{ ap.password.set ? 'New password' : 'Password' }}</label>
                <input #nextPassword id="next-password" type="password" autocomplete="new-password" [attr.minlength]="ap.policy.passwordRules.minLength"
                  [attr.maxlength]="ap.policy.passwordRules.maxLength" required [disabled]="busy()" aria-describedby="next-password-rules" />
                <div id="next-password-rules"><app-password-meter [field]="nextPassword" [rules]="ap.policy.passwordRules" [email]="data.user.email" [check]="checkPassword" /></div>
                <div class="row"><button type="submit" class="small" [disabled]="busy()">{{ ap.password.set ? 'Change password' : 'Add password' }}</button></div>
              </form>
            </section>
          }
        }

        <section class="panel">
          <header class="panel-head">
            <span class="tile"><app-icon name="passkey" /></span>
            <div><h2>Passkeys</h2><p class="panel-sub">Sign in with your fingerprint, face or screen lock. They can't be phished.</p></div>
          </header>
          @if (data.passkeys.length === 0) {
            <p class="empty-line">No passkeys yet. You'll be offered one the next time you sign in with your password.</p>
          } @else {
            <ul class="list">
              @for (p of data.passkeys; track p.id) {
                <li>
                  <div>
                    <strong>{{ p.name }}</strong>
                    @if (p.synced) { <span class="badge">Synced</span> }
                    <p class="meta">Added {{ when(p.created_at) }}@if (p.last_used_at) { · last used {{ when(p.last_used_at) }} }</p>
                  </div>
                  <button type="button" class="secondary small" (click)="removePasskey(p)" [disabled]="busy()">Remove</button>
                </li>
              }
            </ul>
          }
        </section>

        <section class="panel">
          <header class="panel-head">
            <span class="tile"><app-icon name="shield" /></span>
            <div><h2>Two-step verification</h2><p class="panel-sub">A code from an authenticator app after your password.</p></div>
            <span class="pill" [class.on]="data.mfa.totp" aria-hidden="true">{{ data.mfa.totp ? 'On' : 'Off' }}</span>
          </header>
          @if (recoveryCodes(); as codes) {
            <p>Save these recovery codes somewhere safe, like a password manager. Each one signs you in once if you lose your phone.</p>
            <pre class="codes">{{ codes.join('\n') }}</pre>
            <div class="row">
              <button type="button" class="secondary small" (click)="copy(codes.join('\n'))">Copy</button>
              <button type="button" class="small" (click)="recoveryCodes.set(null)">I've saved them</button>
            </div>
          } @else if (totpSetup(); as setup) {
            <div class="setup">
              <app-qr [text]="setup.otpauth_uri" label="QR code for your authenticator app" />
              <div>
                <ol class="steps">
                  <li>Open an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…) and scan this code.</li>
                  <li>Can't scan? Choose “enter a setup key” and type <code class="key">{{ grouped(setup.secret) }}</code>,
                    or <a [href]="setup.otpauth_uri">open it in the app</a> on this device.</li>
                  <li>Enter the 6-digit code the app shows.</li>
                </ol>
                <form class="inline" (submit)="confirmTotp($event, setupCode)" novalidate>
                  <input #setupCode inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="123456" aria-label="Code from the app" [disabled]="busy()" />
                  <button type="submit" class="small" [disabled]="busy()">Turn on</button>
                  <button type="button" class="secondary small" (click)="totpSetup.set(null)" [disabled]="busy()">Cancel</button>
                </form>
              </div>
            </div>
          } @else if (data.mfa.totp) {
            <p>On. Signing in with your password also asks for a code from your authenticator app.
              {{ data.mfa.recovery_codes_left }} recovery codes left.</p>
            <form class="inline" (submit)="$event.preventDefault()" novalidate>
              <input #manageCode inputmode="numeric" autocomplete="one-time-code" maxlength="14" placeholder="Code from the app" aria-label="Code from the app" [disabled]="busy()" />
              <button type="button" class="secondary small" (click)="newRecoveryCodes(manageCode)" [disabled]="busy()">New recovery codes</button>
              <button type="button" class="secondary small" (click)="disableTotp(manageCode)" [disabled]="busy()">Turn off</button>
            </form>
          } @else {
            <div class="row spread">
              <p class="muted">Add a code from an authenticator app as a second step after your password.</p>
              <button type="button" class="secondary small" (click)="startTotp()" [disabled]="busy()">Set up an authenticator app</button>
            </div>
          }
        </section>

        <section class="panel">
          <header class="panel-head">
            <span class="tile"><app-icon name="phone" /></span>
            <div><h2>Phones that approve sign-ins</h2><p class="panel-sub">The geeth.world authenticator app on your phone.</p></div>
          </header>
          @if (pairing(); as pair) {
            <div class="setup">
              <app-qr [text]="pair.link" label="Pairing QR code" />
              <div>
                <p>Open the geeth.world authenticator app on your phone, choose “Pair”, and scan this code. It works once, for 10 minutes.</p>
                <p class="hint">Can't scan? Copy the pairing link into the app: <button type="button" class="link inline-link" (click)="copy(pair.link)">copy link</button></p>
                <button type="button" class="secondary small" (click)="donePairing()">Done</button>
              </div>
            </div>
          } @else {
            @if (data.authenticators.length) {
              <ul class="list">
                @for (d of data.authenticators; track d.id) {
                  <li>
                    <div>
                      <strong>{{ d.name }}</strong>
                      <p class="meta">Paired {{ when(d.paired_at) }}@if (d.last_used_at) { · last used {{ when(d.last_used_at) }} }</p>
                    </div>
                    <button type="button" class="secondary small" (click)="removePhone(d)" [disabled]="busy()">Remove</button>
                  </li>
                }
              </ul>
              <div class="row end"><button type="button" class="secondary small" (click)="startPairing()" [disabled]="busy()">Pair a phone</button></div>
            } @else {
              <div class="row spread">
                <p class="muted">Approve sign-ins with a tap on your phone instead of typing codes.</p>
                <button type="button" class="secondary small" (click)="startPairing()" [disabled]="busy()">Pair a phone</button>
              </div>
            }
          }
        </section>

        <section class="panel">
          <header class="panel-head">
            <span class="tile"><app-icon name="id" /></span>
            <div><h2>Verify your identity</h2><p class="panel-sub">For apps that need to know who you really are.</p></div>
          </header>
          @switch (identity()?.status) {
            @case ('verified') {
              <p class="status-line ok"><app-icon name="check" [size]="18" />Your ID is verified ({{ documentLabel(identity()!.document_type) }}, {{ identity()!.country }})@if (identity()!.verified_at; as at) {, since {{ when(at) }}}.</p>
            }
            @case ('pending') {
              <p class="status-line"><app-icon name="clock" [size]="18" /><span class="muted">Your ID photos were sent@if (identity()!.submitted_at; as at) { {{ when(at) }}} and are waiting for review. This page updates when there is an answer.</span></p>
            }
            @default {
              @if (identity()?.status === 'rejected') {
                <p class="error" role="alert">Your last ID check was not accepted@if (identity()!.reason; as reason) {: {{ reason }}}. You can try again.</p>
              }
              @if (capture(); as cap) {
                <div class="setup">
                  <app-qr [text]="cap.url" label="QR code to continue on your phone" />
                  <div>
                    <p>Scan this code with your phone's camera and follow the steps: a photo of your ID, then a selfie. The link works once, for 30 minutes.</p>
                    <p class="hint">Already on a phone? <a [href]="cap.url">Continue on this device</a> · <button type="button" class="link inline-link" (click)="copy(cap.url)">copy link</button></p>
                    <button type="button" class="secondary small" (click)="stopCapture()">Cancel</button>
                  </div>
                </div>
              } @else {
                <div class="row spread">
                  <p class="muted">
                    Take a photo of your passport, driver's licence or ID card and a selfie; an administrator compares them.
                    Your photos are kept encrypted for a limited time, then deleted.
                  </p>
                  <button type="button" class="secondary small" (click)="startIdentity()" [disabled]="busy()">Verify your ID</button>
                </div>
              }
            }
          }
        </section>

        <p class="hint center"><app-icon name="alert" [size]="16" />Don't recognize a device or passkey? Remove it and reset your password.</p>

        @if (!data.impersonation) {
          <section class="panel danger-zone" aria-labelledby="delete-account-title">
            <header class="panel-head">
              <span class="tile"><app-icon name="alert" /></span>
              <div><h2 id="delete-account-title">Delete account</h2><p class="panel-sub">Remove your account and everything stored with it, for good.</p></div>
            </header>
            @if (deleteOpen()) {
              <p>This deletes your sign-in details, passkeys, paired phones, ID photos, app access and devices. Every app signs you out.
                It can't be undone: to come back you would need a new account.</p>
              <form (submit)="deleteAccount($event, deleteConfirm, data.user.email)" novalidate>
                <label for="delete-confirm">Type <strong>{{ data.user.email }}</strong> to confirm</label>
                <input #deleteConfirm id="delete-confirm" type="email" autocomplete="off" spellcheck="false" maxlength="254"
                  [disabled]="busy()" (input)="deleteText.set(deleteConfirm.value)" />
                <div class="row">
                  <button type="submit" class="danger small" [disabled]="busy() || !confirmsEmail(data.user.email)">Delete my account</button>
                  <button type="button" class="secondary small" (click)="cancelDelete()" [disabled]="busy()">Cancel</button>
                </div>
              </form>
            } @else {
              <div class="row spread">
                <p class="muted">Deleting your account can't be undone. Apps you used with it will no longer know you.</p>
                <button type="button" class="secondary small" (click)="deleteOpen.set(true)" [disabled]="busy()">Delete account…</button>
              </div>
            }
          </section>
        }
      } @else {
        <section class="panel narrow">
          <h1>Your account</h1>
          @if (error(); as message) {
            <p class="error" role="alert">{{ message }}</p>
          }
        </section>
      }
    </app-frame>
  `,
})
export class AccountPage {
  protected readonly tenant = new URLSearchParams(window.location.search).get('tenant') ?? '';
  /** Just activated from an invitation (?welcome=1): a word of welcome and a nudge towards two-step verification. */
  protected readonly welcome = new URLSearchParams(window.location.search).get('welcome') === '1';
  /** 'deleted': the person deleted their account here; nothing is left to show. */
  protected readonly state = signal<'loading' | 'ready' | 'signed-out' | 'deleted'>('loading');
  protected readonly overview = signal<Overview | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly when = when;
  /** Up to two letters for the avatar: from the name, else the email. */
  protected readonly initials = (user: { name: string | null; email: string }) => {
    const words = (user.name ?? '').trim().split(/\s+/).filter(Boolean);
    const letters = words.length ? words.slice(0, 2).map((w) => w[0]) : [user.email[0] ?? '?'];
    return letters.join('').toUpperCase();
  };
  protected readonly totpSetup = signal<{ secret: string; otpauth_uri: string } | null>(null);
  protected readonly recoveryCodes = signal<string[] | null>(null);
  protected readonly pairing = signal<{ link: string } | null>(null);
  protected readonly identity = signal<IdentityStatus | null>(null);
  /** The phone link while someone is taking their ID photos. */
  protected readonly capture = signal<{ url: string } | null>(null);
  private poll: ReturnType<typeof setInterval> | null = null;
  protected readonly documentLabel = (type: string | null | undefined) => (type ? DOCUMENTS[type] ?? type : 'ID');
  protected readonly grouped = groupedKey;
  /** The project's rules for passwords, and this account's password (null until read, or if the server does not say). */
  protected readonly accountPolicy = signal<AccountPolicy | null>(null);
  protected readonly passwordSaved = signal(false);
  /** The live checklist's server check, for this account. */
  protected readonly checkPassword = passwordChecker(() => ({ tenant: this.tenant }));
  /** Delete account: the typed confirmation is open, and what has been typed so far. */
  protected readonly deleteOpen = signal(false);
  protected readonly deleteText = signal('');
  /** The delete button waits until the email is typed exactly (case and spaces aside), as the server checks. */
  protected readonly confirmsEmail = (email: string) => this.deleteText().trim().toLowerCase() === email.trim().toLowerCase();

  constructor() {
    void this.load();
    inject(DestroyRef).onDestroy(() => this.stopPolling());
  }

  private async load(): Promise<void> {
    try {
      this.overview.set(await apiCall<Overview>(`/account/overview?tenant=${encodeURIComponent(this.tenant)}`));
      this.identity.set(await apiCall<IdentityStatus>(`/account/identity?tenant=${encodeURIComponent(this.tenant)}`));
      await this.loadPolicy();
      this.state.set('ready');
    } catch (err) {
      if (err instanceof LoginError && err.code === 'not_signed_in') return this.state.set('signed-out');
      this.state.set('ready');
      this.fail(err);
    }
  }

  /** The password section needs the project's rules; without them it stays hidden (nothing else depends on it). */
  private async loadPolicy(): Promise<void> {
    try {
      const body = await apiCall<Record<string, unknown>>(`/account/policy?tenant=${encodeURIComponent(this.tenant)}`);
      const password = (body['password'] ?? {}) as Record<string, unknown>;
      this.accountPolicy.set({
        policy: parsePolicy(body),
        password: {
          set: password['set'] === true,
          changedAt: typeof password['changed_at'] === 'string' ? password['changed_at'] : null,
          expiresAt: typeof password['expires_at'] === 'string' ? password['expires_at'] : null,
        },
      });
    } catch {
      this.accountPolicy.set(null);
    }
  }

  /** Changes (or adds) the password: the project's rules apply; other devices are signed out. */
  protected async changePassword(event: Event, current: HTMLInputElement, next: HTMLInputElement): Promise<void> {
    event.preventDefault();
    this.passwordSaved.set(false);
    const hasPassword = this.accountPolicy()?.password.set ?? true;
    if (hasPassword && !current.value) return this.error.set('Enter your current password.');
    if (!next.value) return this.error.set('Choose a new password.');
    await this.act(async () => {
      await apiPost('/account/password', { tenant: this.tenant, ...(hasPassword ? { current_password: current.value } : {}), new_password: next.value });
      current.value = '';
      next.value = '';
      // Empties the checklist too (it follows the field's input events).
      next.dispatchEvent(new Event('input'));
      this.passwordSaved.set(true);
      await this.loadPolicy();
      this.overview.set(await apiCall<Overview>(`/account/overview?tenant=${encodeURIComponent(this.tenant)}`));
    });
  }

  protected async signOut(session: AccountSession): Promise<void> {
    const question = session.current ? 'Sign out of this device?' : `Sign out of ${session.device}? Every app on it will be signed out.`;
    if (!confirm(question)) return;
    await this.act(async () => {
      if (session.current) {
        // Ends the session here and in every app used with it: apps that sign out in the browser
        // (front-channel or SAML single logout) need the auth server's "Signing you out" page.
        const next = await signOutOfApps(this.tenant);
        if (next) return browser.assign(next);
        return this.state.set('signed-out');
      }
      await apiPost('/account/sessions/revoke', { tenant: this.tenant, session_id: session.id });
      await this.load();
    });
  }

  protected async removePasskey(passkey: AccountPasskey): Promise<void> {
    if (!confirm(`Remove the passkey "${passkey.name}"? You won't be able to sign in with it any more.`)) return;
    await this.act(async () => {
      await apiPost('/account/passkeys/delete', { tenant: this.tenant, credential_id: passkey.id });
      await this.load();
    });
  }

  protected async startTotp(): Promise<void> {
    await this.act(async () => this.totpSetup.set(await apiPost('/account/totp/setup', { tenant: this.tenant })));
  }

  protected async confirmTotp(event: Event, code: HTMLInputElement): Promise<void> {
    event.preventDefault();
    await this.act(async () => {
      const result = await apiPost<{ recovery_codes: string[] }>('/account/totp/confirm', { tenant: this.tenant, code: code.value.trim() });
      this.totpSetup.set(null);
      this.recoveryCodes.set(result.recovery_codes);
      await this.load();
    });
  }

  protected async newRecoveryCodes(code: HTMLInputElement): Promise<void> {
    await this.act(async () => {
      const result = await apiPost<{ recovery_codes: string[] }>('/account/recovery-codes', { tenant: this.tenant, code: code.value.trim() });
      this.recoveryCodes.set(result.recovery_codes);
      await this.load();
    });
  }

  protected async disableTotp(code: HTMLInputElement): Promise<void> {
    if (!confirm('Turn off two-step verification? Your password alone will sign you in.')) return;
    await this.act(async () => {
      await apiPost('/account/totp/disable', { tenant: this.tenant, code: code.value.trim() });
      await this.load();
    });
  }

  /** Geeth LLC support ends its "sign in as" session here (it ends by itself after 15 minutes). */
  protected async endSupport(): Promise<void> {
    await this.act(async () => {
      await apiPost('/account/impersonation/end', { tenant: this.tenant });
      this.overview.set(null);
      this.state.set('signed-out');
    });
  }

  protected async startPairing(): Promise<void> {
    await this.act(async () => {
      const result = await apiPost<{ pairing_link: string; recovery_codes?: string[] }>('/account/authenticator/pair', { tenant: this.tenant });
      this.pairing.set({ link: result.pairing_link });
      // First second factor: recovery codes come with it so a lost phone never locks the account.
      if (result.recovery_codes) this.recoveryCodes.set(result.recovery_codes);
    });
  }

  protected async donePairing(): Promise<void> {
    this.pairing.set(null);
    await this.load();
  }

  protected async removePhone(device: { id: string; name: string }): Promise<void> {
    if (!confirm(`Remove "${device.name}"? It will no longer be able to approve sign-ins.`)) return;
    await this.act(async () => {
      await apiPost('/account/authenticator/delete', { tenant: this.tenant, device_id: device.id });
      await this.load();
    });
  }

  /** Shows the QR code for the phone, then watches until the photos arrive. */
  protected async startIdentity(): Promise<void> {
    await this.act(async () => {
      const result = await apiPost<{ capture_url: string }>('/account/identity/start', { tenant: this.tenant });
      this.capture.set({ url: result.capture_url });
      this.stopPolling();
      this.poll = setInterval(() => void this.checkIdentity(), 4000);
    });
  }

  private async checkIdentity(): Promise<void> {
    try {
      const status = await apiCall<IdentityStatus>(`/account/identity?tenant=${encodeURIComponent(this.tenant)}`);
      this.identity.set(status);
      if (status.status === 'pending' || status.status === 'verified') this.stopCapture();
    } catch {
      // A missed poll is fine; the next one tries again.
    }
  }

  protected stopCapture(): void {
    this.capture.set(null);
    this.stopPolling();
  }

  private stopPolling(): void {
    if (this.poll) clearInterval(this.poll);
    this.poll = null;
  }

  protected cancelDelete(): void {
    this.deleteOpen.set(false);
    this.deleteText.set('');
  }

  /**
   * Deletes the account for good. The server checks the typed email again, asks for a recent
   * sign-in, ends every session (apps are told) and clears the cookie; the page then shows that it is gone.
   */
  protected async deleteAccount(event: Event, field: HTMLInputElement, email: string): Promise<void> {
    event.preventDefault();
    if (!this.confirmsEmail(email)) return this.error.set('Type your email address exactly to confirm.');
    await this.act(async () => {
      await apiPost('/account/delete', { tenant: this.tenant, confirm_email: field.value.trim() });
      this.stopCapture();
      this.overview.set(null);
      this.cancelDelete();
      this.state.set('deleted');
    });
  }

  protected copy(text: string): void {
    void navigator.clipboard?.writeText(text);
  }

  private async act(action: () => Promise<unknown>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
    } catch (err) {
      if (err instanceof LoginError && err.code === 'not_signed_in') this.state.set('signed-out');
      else this.fail(err);
    } finally {
      this.busy.set(false);
    }
  }

  private fail(err: unknown): void {
    if (err instanceof LoginError && err.description) this.error.set(err.description);
    else this.error.set("Something went wrong. Try again.");
  }
}
