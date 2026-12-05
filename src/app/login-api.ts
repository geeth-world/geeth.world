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
  'second_factor_required',
];

/** What happens after a successful sign-in: back to the app, or first an offer to add a passkey. */
export type MfaMethod = 'push' | 'totp' | 'recovery' | 'email';
export type LoginOutcome =
  | { redirectTo: string }
  /** deviceKeyRequired: a security-key-only app, and this account has no key yet; it must be added now. */
  | { enrollToken: string; deviceKeyRequired: boolean }
  | { mfa: MfaMethod[] };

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

  private outcome(body: { redirect_to?: string; enroll_token?: string; enroll_required?: string; mfa_required?: boolean; methods?: MfaMethod[] }): LoginOutcome {
    if (body.mfa_required) return { mfa: body.methods ?? [] };
    if (body.enroll_token) return { enrollToken: body.enroll_token, deviceKeyRequired: body.enroll_required === 'device_key' };
    return { redirectTo: safeRedirect(body.redirect_to) };
  }

  /**
   * What to show: the app's name, whether "Create an account" is offered, and whether the app
   * asked to open on the sign-up form (prompt=create).
   */
  async transaction(tx: string): Promise<{ clientName: string; signupEnabled: boolean; signup: boolean }> {
    const body = await this.call<{ client_name: string; signup_enabled?: boolean; signup?: boolean }>(
      `/login/transaction?tx=${encodeURIComponent(tx)}`);
    return { clientName: body.client_name, signupEnabled: body.signup_enabled === true, signup: body.signup === true };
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

  async continueToApp(enrollToken: string): Promise<string> {
    const body = await this.post<{ redirect_to: string }>('/login/continue', { enroll_token: enrollToken });
    return safeRedirect(body.redirect_to);
  }
}
