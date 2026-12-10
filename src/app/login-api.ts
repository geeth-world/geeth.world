import { Injectable, signal } from '@angular/core';
import { solvePow } from './pow';
import type { CreationOptionsJSON, RequestOptionsJSON } from './webauthn';

/** Set per build configuration in angular.json (`define`). */
declare const API_ORIGIN: string;

export type LoginErrorCode =
  | 'login_expired'
  | 'invalid_credentials'
  | 'too_many_attempts'
  | 'passkey_failed'
  | 'passkey_exists'
  | 'invalid_code'
  | 'weak_password'
  | 'not_signed_in'
  | 'reauth_required'
  | 'not_found'
  | 'security_key_required'
  | 'device_key_required'
  | 'challenge_required'
  | 'signup_disabled'
  | 'second_factor_required'
  | 'mfa_setup_required'
  | 'setup_expired'
  | 'network'
  | 'unknown';

export class LoginError extends Error {
  /** The server's human-readable explanation, when it sent one (e.g. which password rule failed). */
  constructor(readonly code: LoginErrorCode, readonly description?: string, readonly data: Record<string, unknown> = {}) {
    super(code);
  }
}

const KNOWN: readonly LoginErrorCode[] = [
  'login_expired', 'invalid_credentials', 'too_many_attempts', 'passkey_failed', 'passkey_exists', 'invalid_code', 'weak_password',
  'not_signed_in', 'reauth_required', 'not_found', 'security_key_required', 'device_key_required', 'challenge_required', 'signup_disabled',
  'second_factor_required', 'mfa_setup_required', 'setup_expired',
];

export type MfaMethod = 'push' | 'totp' | 'recovery' | 'email';
/**
 * Two-step set-up after signing in. 'offered': nothing is set up yet, and "Later" goes on to the
 * app. 'required': the app needs two factors, so an authenticator app or passkey must be added first.
 */
export type MfaSetup = 'offered' | 'required';
/** What comes after the emailed code for someone with nothing set up: a security key, or two-step set-up. */
export type SetupKind = 'security_key' | 'two_step';

/** What happens after a sign-in step: back to the app, a second step, or first something to add. */
export type LoginOutcome =
  | { redirectTo: string }
  /** deviceKeyRequired: a security-key-only app, and this account has no key yet; it must be added now. */
  | { enrollToken: string; deviceKeyRequired: boolean; setup?: MfaSetup }
  /** setupRequired and emailHint: nothing is set up, so the emailed code comes first, then `setupRequired`. */
  | { mfa: MfaMethod[]; setupRequired?: SetupKind; emailHint?: string };

/** An identity provider offered as “Continue with <name>”. */
export interface FederatedProvider {
  id: string;
  name: string;
  type: 'google' | 'microsoft' | 'oidc';
}

const PROVIDER_TYPES: readonly string[] = ['google', 'microsoft', 'oidc'];

function providerList(value: unknown): FederatedProvider[] {
  if (!Array.isArray(value)) return [];
  return value.filter((p): p is FederatedProvider =>
    !!p && typeof p.id === 'string' && typeof p.name === 'string' && PROVIDER_TYPES.includes(p.type));
}

/**
 * Where the browser goes to sign in with an identity provider: the auth server, which sends it on
 * to the provider (PKCE, state and nonce are its business) and brings it back to this page.
 */
export function federatedStartUrl(tx: string, providerId: string, loginHint?: string): string {
  const params = new URLSearchParams({ tx, provider: providerId, ...(loginHint ? { login_hint: loginHint } : {}) });
  return `${API_ORIGIN}/login/federated/start?${params}`;
}

function safeRedirect(value: unknown): string {
  const url = new URL(String(value));
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new LoginError('unknown');
  return url.toString();
}

/**
 * One call to the auth server. `credentials: 'include'` sends the HttpOnly transaction and
 * session cookies, which this page can never read itself. Errors become LoginError.
 */
export async function apiCall<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_ORIGIN}${path}`, { ...init, credentials: 'include', mode: 'cors', cache: 'no-store' });
  } catch {
    throw new LoginError('network');
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const code = body['error'] as LoginErrorCode;
    const description = typeof body['error_description'] === 'string' ? body['error_description'] : undefined;
    throw new LoginError(KNOWN.includes(code) ? code : 'unknown', description, body);
  }
  return body as T;
}

export function apiPost<T>(path: string, payload: unknown): Promise<T> {
  return apiCall<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
}

/** The auth server's /login/* endpoints, used by the sign-in page. */
@Injectable({ providedIn: 'root' })
export class LoginApi {
  /** True while the page proves it is not a robot (shown as a status line). */
  readonly checkingRobot = signal(false);

  /**
   * Sends the request; if the server asks for a "not a robot" proof, does the work and sends
   * it once more with the solution. People only see this after failed attempts.
   */
  private async post<T>(path: string, payload: object): Promise<T> {
    try {
      return await apiPost<T>(path, payload);
    } catch (err) {
      if (!(err instanceof LoginError) || err.code !== 'challenge_required') throw err;
      const challenge = String(err.data['challenge'] ?? '');
      const difficulty = Number(err.data['difficulty']);
      if (!challenge || !Number.isInteger(difficulty) || difficulty > 24) throw new LoginError('unknown');
      this.checkingRobot.set(true);
      try {
        const nonce = await solvePow(challenge, difficulty);
        return await apiPost<T>(path, { ...payload, pow: { challenge, nonce } });
      } finally {
        this.checkingRobot.set(false);
      }
    }
  }

  private call<T>(path: string): Promise<T> {
    return apiCall<T>(path);
  }

  private outcome(body: {
    redirect_to?: string; enroll_token?: string; enroll_required?: string; mfa_setup?: string;
    mfa_required?: boolean; methods?: MfaMethod[]; setup_required?: string; email_hint?: string;
  }): LoginOutcome {
    if (body.mfa_required) {
      const setup = body.setup_required === 'two_step' || body.setup_required === 'security_key' ? body.setup_required : null;
      return { mfa: body.methods ?? [], ...(setup ? { setupRequired: setup, emailHint: String(body.email_hint ?? '') } : {}) };
    }
    if (body.enroll_token) {
      const setup = body.mfa_setup === 'offered' || body.mfa_setup === 'required' ? body.mfa_setup : null;
      return { enrollToken: body.enroll_token, deviceKeyRequired: body.enroll_required === 'device_key', ...(setup ? { setup } : {}) };
    }
    return { redirectTo: safeRedirect(body.redirect_to) };
  }

  /**
   * What to show: the app's name, whether "Create an account" is offered, whether the app
   * asked to open on the sign-up form (prompt=create), and the identity providers to offer.
   */
  async transaction(tx: string): Promise<{ clientName: string; signupEnabled: boolean; signup: boolean; providers: FederatedProvider[] }> {
    const body = await this.call<{ client_name: string; signup_enabled?: boolean; signup?: boolean; providers?: unknown }>(
      `/login/transaction?tx=${encodeURIComponent(tx)}`);
    return {
      clientName: body.client_name, signupEnabled: body.signup_enabled === true, signup: body.signup === true, providers: providerList(body.providers),
    };
  }

  /** Home-realm discovery: the provider people with this email sign in with, if their domain has one. */
  async discoverRealm(tx: string, email: string): Promise<FederatedProvider | null> {
    const body = await apiPost<{ provider?: unknown }>('/login/federated/discover', { tx, email });
    return providerList([body.provider])[0] ?? null;
  }

  /** Finishes a sign-in at an identity provider (the first step); a second step may follow. */
  async completeFederated(tx: string): Promise<LoginOutcome> {
    return this.outcome(await apiPost('/login/federated/complete', { tx }));
  }

  /** Emails a sign-up code (or, for an address that already has an account, a note saying so). */
  async requestSignup(tx: string, email: string): Promise<void> {
    await this.post('/login/signup/request', { tx, email });
  }

  /** Creates the account with the emailed code and signs it in. */
  async completeSignup(tx: string, account: { email: string; code: string; password: string; name: string }): Promise<LoginOutcome> {
    return this.outcome(await this.post('/login/signup/complete', { tx, ...account }));
  }

  async passwordLogin(tx: string, email: string, password: string): Promise<LoginOutcome> {
    return this.outcome(await this.post('/login/password', { tx, email, password }));
  }

  passkeyOptions(tx: string): Promise<RequestOptionsJSON> {
    return this.post('/login/passkey/options', { tx });
  }

  async passkeyLogin(tx: string, credential: unknown): Promise<LoginOutcome> {
    return this.outcome(await this.post('/login/passkey', { tx, credential }));
  }

  registerOptions(enrollToken: string): Promise<CreationOptionsJSON> {
    return this.post('/login/passkey/register/options', { enroll_token: enrollToken });
  }

  async register(enrollToken: string, credential: unknown): Promise<void> {
    await this.post('/login/passkey/register', { enroll_token: enrollToken, credential });
  }

  /** Emails a sign-in code when email is the offered second factor; returns the masked address. */
  async sendMfaEmail(tx: string): Promise<string> {
    return (await this.post<{ sent_to: string }>('/login/mfa/email/send', { tx })).sent_to;
  }

  /** Sends the approval to the user's phone; returns the number to show. */
  async startPush(tx: string): Promise<number> {
    return (await this.post<{ number: number }>('/login/mfa/push/start', { tx })).number;
  }

  async pushStatus(tx: string): Promise<'pending' | 'approved' | 'denied' | 'expired'> {
    return (await this.call<{ status: 'pending' | 'approved' | 'denied' | 'expired' }>(`/login/mfa/push/status?tx=${encodeURIComponent(tx)}`)).status;
  }

  async verifyMfa(tx: string, method: MfaMethod, code: string): Promise<LoginOutcome> {
    return this.outcome(await this.post('/login/mfa/verify', { tx, method, code }));
  }

  async requestPasswordReset(tx: string, email: string): Promise<void> {
    await this.post('/login/password-reset/request', { tx, email });
  }

  async completePasswordReset(tx: string, email: string, code: string, password: string): Promise<LoginOutcome> {
    return this.outcome(await this.post('/login/password-reset/complete', { tx, email, code, password }));
  }

  /** Emails a confirmation code; returns the masked address it went to. */
  async sendConfirmCode(enrollToken: string): Promise<string> {
    return (await this.post<{ sent_to: string }>('/login/passkey/confirm/send', { enroll_token: enrollToken })).sent_to;
  }

  async verifyConfirmCode(enrollToken: string, code: string): Promise<void> {
    await this.post('/login/passkey/confirm/verify', { enroll_token: enrollToken, code });
  }

  /** A new authenticator-app secret for the set-up step after signing in. */
  async setupTotp(enrollToken: string): Promise<{ secret: string; otpauthUri: string }> {
    const body = await this.post<{ secret: string; otpauth_uri: string }>('/login/setup/totp', { enroll_token: enrollToken });
    return { secret: body.secret, otpauthUri: body.otpauth_uri };
  }

  /** Turns the authenticator app on with its first code; returns the recovery codes, shown once. */
  async confirmTotpSetup(enrollToken: string, code: string): Promise<string[]> {
    return (await this.post<{ recovery_codes: string[] }>('/login/setup/totp/confirm', { enroll_token: enrollToken, code })).recovery_codes;
  }

  /** Back to the app. `later`: the person chose "Later" on the two-step set-up offer (remembered for 7 days on this device). */
  async continueToApp(enrollToken: string, { later = false } = {}): Promise<string> {
    const body = await this.post<{ redirect_to: string }>('/login/continue', { enroll_token: enrollToken, ...(later ? { later: true } : {}) });
    return safeRedirect(body.redirect_to);
  }
}
