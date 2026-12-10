import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { apiPost, LoginError } from './login-api';
import { Frame } from './ui/frame';
import { Icon } from './ui/icon';

/** What the server says about a typed code (POST /device/lookup). */
export interface DeviceRequest {
  user_code: string;
  client_name: string;
  scope: string[];
  expires_in: number;
  signed_in: boolean;
  user?: { email: string; name: string | null };
  step_up?: boolean;
}

/** Leaving the page goes through here, so specs can watch it instead of navigating jsdom. */
export const deviceBrowser = {
  assign: (url: string) => window.location.assign(url),
};

/** The letters a user code is made of (no vowels, so no words; no look-alikes). Mirrors the server. */
const CODE_LETTERS = /[^BCDFGHJKLMNPQRSTVWXZ]/g;

/**
 * Tidies what the person types into XXXX-XXXX: upper case, only code letters, a hyphen after
 * four. Pasted codes with spaces or dashes work too.
 */
export function formatCode(raw: string): string {
  const letters = raw.toUpperCase().replace(CODE_LETTERS, '').slice(0, 8);
  return letters.length > 4 ? `${letters.slice(0, 4)}-${letters.slice(4)}` : letters;
}

/** What each scope lets the device do, in plain words. openid is the sign-in itself. */
export const SCOPE_TEXT: Record<string, string> = {
  profile: 'See your name',
  email: 'See your email address',
  offline_access: 'Stay signed in until you sign out',
  identity: 'See whether your ID is verified, with your verified name and date of birth',
};

const MESSAGES: Record<string, string> = {
  invalid_code: "That code isn't valid or has expired. Check the code on your device and try again.",
  too_many_attempts: 'Too many wrong codes. Wait a few minutes, then try again.',
  network: "Can't reach geeth.world. Check your connection and try again.",
};

type View = 'enter' | 'loading' | 'confirm' | 'approved' | 'denied' | 'refused';

/**
 * geeth.world/device: the other half of signing in on a TV, console or command line (RFC 8628).
 * The person types the code the device shows, signs in here if needed, checks which app is
 * asking and that the code matches, then approves or denies.
 */
@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Frame, Icon],
  styles: `
    .code-input { font-family: var(--mono); font-size: 22px; letter-spacing: 0.18em; text-align: center; text-transform: uppercase; }
    .device-code {
      margin: 4px 0 18px; padding: 14px 0; font-family: var(--mono); font-size: 30px; font-weight: 650; letter-spacing: 0.16em;
      text-align: center; color: var(--accent); background: var(--accent-soft); border-radius: 14px;
    }
    .scopes { margin: 0 0 18px; padding: 0; list-style: none; display: grid; gap: 8px; }
    .scopes li { display: flex; gap: 10px; align-items: flex-start; font-size: 14px; }
    .scopes .icon { color: var(--ok); margin-top: 1px; }
    .who { margin: 0 0 18px; padding: 10px 12px; font-size: 14px; color: var(--muted); background: var(--subtle); border-radius: 10px; overflow-wrap: anywhere; }
    .who strong { color: var(--text); }
    .actions.two { grid-template-columns: 1fr 1fr; }
  `,
  template: `
    <app-frame>
      @switch (view()) {
        @case ('loading') {
          <div class="state"><span class="spinner" aria-hidden="true"></span><p class="muted" role="status">Checking the code…</p></div>
        }
        @case ('enter') {
          <span class="state-icon"><app-icon name="devices" [size]="24" /></span>
          <h1>Connect a device</h1>
          <p class="muted">Enter the code shown on your TV, console or command line.</p>
          <form (submit)="submitCode($event)" novalidate>
            <label for="user-code">Code</label>
            <input id="user-code" class="code-input" [value]="code()" (input)="typed($event)" placeholder="XXXX-XXXX" maxlength="9"
              autocomplete="off" autocapitalize="characters" spellcheck="false" [disabled]="busy()" aria-describedby="code-hint" />
            <p class="hint" id="code-hint">Eight letters. Upper or lower case both work.</p>
            @if (error(); as message) { <p class="error" role="alert">{{ message }}</p> }
            <div class="actions"><button type="submit" [disabled]="busy()">{{ busy() ? 'Checking…' : 'Continue' }}</button></div>
          </form>
        }
        @case ('confirm') {
          @if (request(); as r) {
            <span class="state-icon"><app-icon name="devices" [size]="24" /></span>
            <p class="eyebrow">Device sign-in</p>
            <h1>{{ r.client_name }} on a TV or CLI wants to sign in</h1>
            <p class="muted">Only continue if this code matches the one on your device. If you didn't start this, deny it.</p>
            <div class="device-code" aria-label="Code">{{ r.user_code }}</div>
            @if (grants().length) {
              <ul class="scopes" aria-label="It will be able to">
                @for (g of grants(); track g) { <li><app-icon name="check" [size]="18" /> {{ g }}</li> }
              </ul>
            }
            @if (error(); as message) { <p class="error" role="alert">{{ message }}</p> }
            @if (r.signed_in && !r.step_up) {
              <p class="who">Signing in as <strong>{{ r.user?.email }}</strong></p>
              <div class="actions two">
                <button type="button" class="secondary" (click)="answer(false)" [disabled]="busy()">Deny</button>
                <button type="button" (click)="answer(true)" [disabled]="busy()">{{ busy() ? 'Approving…' : 'Approve' }}</button>
              </div>
            } @else {
              @if (r.step_up) { <p class="hint">{{ r.client_name }} needs a stronger sign-in than this browser's. Sign in again to approve it.</p> }
              <div class="actions">
                <button type="button" (click)="signIn()" [disabled]="busy()"><app-icon name="lock" [size]="18" /> {{ r.step_up ? 'Sign in again to continue' : 'Sign in to continue' }}</button>
                @if (r.signed_in) { <button type="button" class="secondary" (click)="answer(false)" [disabled]="busy()">Deny</button> }
              </div>
            }
            <div class="switch"><button type="button" class="link" (click)="startOver()">Use a different code</button></div>
          }
        }
        @case ('approved') {
          <span class="state-icon ok"><app-icon name="check" [size]="24" /></span>
          <h1>You're signed in on your device</h1>
          <p class="muted">{{ request()?.client_name }} is signing you in now. You can close this page.</p>
        }
        @case ('denied') {
          <span class="state-icon warn"><app-icon name="shield" [size]="24" /></span>
          <h1>Request denied</h1>
          <p class="muted">{{ request()?.client_name }} was not signed in. If you didn't start this, there is nothing else to do.</p>
          <div class="actions"><button type="button" class="secondary" (click)="startOver()">Enter another code</button></div>
        }
        @case ('refused') {
          <span class="state-icon warn"><app-icon name="alert" [size]="24" /></span>
          <h1>You can't use {{ request()?.client_name }}</h1>
          <p class="muted">{{ error() }}</p>
          <div class="actions"><button type="button" class="secondary" (click)="startOver()">Enter another code</button></div>
        }
      }
    </app-frame>
  `,
})
export class DevicePage {
  protected readonly view = signal<View>('enter');
  protected readonly code = signal('');
  protected readonly request = signal<DeviceRequest | null>(null);
  protected readonly grants = signal<string[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    // From verification_uri_complete, or back from signing in: look the code up at once. The person
    // still sees the app and the code, and must press Approve.
    const fromLink = formatCode(new URLSearchParams(window.location.search).get('user_code') ?? '');
    if (fromLink.length === 9) {
      this.code.set(fromLink);
      void this.lookUp(fromLink);
    }
  }

  protected typed(event: Event): void {
    const input = event.target as HTMLInputElement;
    const formatted = formatCode(input.value);
    input.value = formatted;
    this.code.set(formatted);
  }

  protected async submitCode(event: Event): Promise<void> {
    event.preventDefault();
    if (this.busy()) return;
    if (this.code().length !== 9) return this.error.set('Enter all eight letters of the code.');
    await this.lookUp(this.code());
  }

  protected async signIn(): Promise<void> {
    await this.run(async () => {
      const { redirect_to } = await apiPost<{ redirect_to: string }>('/device/signin', { user_code: this.code() });
      const url = new URL(redirect_to);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new LoginError('unknown');
      deviceBrowser.assign(url.toString());
    });
  }

  protected async answer(approve: boolean): Promise<void> {
    await this.run(async () => {
      await apiPost(approve ? '/device/approve' : '/device/deny', { user_code: this.code() });
      this.view.set(approve ? 'approved' : 'denied');
    });
  }

  protected startOver(): void {
    this.code.set('');
    this.request.set(null);
    this.error.set(null);
    history.replaceState(null, '', '/device');
    this.view.set('enter');
  }

  private async lookUp(code: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    const from = this.view();
    this.view.set('loading');
    try {
      const r = await apiPost<DeviceRequest>('/device/lookup', { user_code: code });
      this.request.set(r);
      this.grants.set(r.scope.map((s) => SCOPE_TEXT[s]).filter((t): t is string => !!t));
      this.view.set('confirm');
    } catch (err) {
      this.view.set(from === 'loading' ? 'enter' : from);
      this.error.set(this.message(err));
    } finally {
      this.busy.set(false);
    }
  }

  private async run(action: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
    } catch (err) {
      this.handle(err);
    } finally {
      this.busy.set(false);
    }
  }

  /** Errors while approving or denying: some change what the page shows. */
  private handle(err: unknown): void {
    const code = err instanceof LoginError ? String(err.data['error'] ?? err.code) : 'unknown';
    if (code === 'access_denied') {
      this.error.set(err instanceof LoginError && err.description ? err.description : "Your account doesn't have access to this app.");
      return this.view.set('refused');
    }
    if (code === 'step_up_required' || code === 'not_signed_in') {
      // The session ended or is not strong enough: offer to sign in (again).
      this.request.update((r) => (r ? { ...r, signed_in: code !== 'not_signed_in', step_up: code === 'step_up_required' } : r));
    }
    if (code === 'invalid_code') {
      this.request.set(null);
      this.view.set('enter');
    }
    this.error.set(this.message(err));
  }

  private message(err: unknown): string {
    if (!(err instanceof LoginError)) return 'Something went wrong. Try again.';
    return MESSAGES[err.code] ?? err.description ?? 'Something went wrong. Try again.';
  }
}
