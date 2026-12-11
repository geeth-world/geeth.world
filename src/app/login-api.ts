import { Injectable, signal } from '@angular/core';
import { solvePow } from './pow';
import type { MeterRules, PasswordChecker, PasswordCheckResult } from './ui/password-meter';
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
  | 'method_disabled'
  | 'network_not_allowed'
  | 'passkey_required'
  | 'reset_disabled'
  | 'signup_domain_not_allowed'
  | 'invitations_closed'
  | 'factor_not_allowed'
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
  'second_factor_required', 'mfa_setup_required', 'setup_expired', 'method_disabled', 'network_not_allowed', 'passkey_required', 'reset_disabled',
  'signup_domain_not_allowed', 'invitations_closed', 'factor_not_allowed',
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
  | { mfa: MfaMethod[]; setupRequired?: SetupKind; emailHint?: string }
  /** The password is older than the project allows: a new one must be chosen before going on. */
  | { passwordExpired: true };

/**
 * The password rules a project sets: each rule (the live checklist under password fields ticks
 * them off as people type) and the same in plain English. The server checks them all again.
 */
export interface PasswordRulesInfo extends MeterRules {
  /** Plain-English lines, e.g. "At least 12 characters.". */
  hints: string[];
}

/** What the project allows on this page (GET /login/policy): its sign-in methods and rules. */
export interface LoginPolicy {
  strategy: 'password' | 'password_two_step' | 'passwordless';
  methods: { password: boolean; passkey: boolean; emailCode: boolean };
  signupOpen: boolean;
  allowedDomains: string[];
  passwordReset: boolean;
  /** How long an emailed reset code works, in minutes (the project's policy; 10 by default). */
  resetCodeMinutes: number;
  passwordRules: PasswordRulesInfo;
  twoStep: { mode: 'off' | 'prompt' | 'required'; setupMethods: ('totp' | 'passkey')[] };
}

/** Reads the server's policy; anything missing or odd keeps today's behaviour. */
export function parsePolicy(body: Record<string, unknown>): LoginPolicy {
  const obj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
  const methods = obj(body['methods']);
  const signup = obj(body['signup']);
  const rules = obj(body['password_rules']);
  const twoStep = obj(body['two_step']);
  const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const strategy = body['strategy'];
  const mode = twoStep['mode'];
  return {
    strategy: strategy === 'passwordless' || strategy === 'password_two_step' ? strategy : 'password',
    methods: { password: methods['password'] !== false, passkey: methods['passkey'] !== false, emailCode: methods['email_code'] === true },
    signupOpen: signup['open'] === true,
    allowedDomains: strings(signup['allowed_domains']),
    passwordReset: body['password_reset'] !== false,
    resetCodeMinutes: num(body['password_reset_minutes'], 10),
    passwordRules: parseRules(rules),
    twoStep: {
      mode: mode === 'off' || mode === 'required' ? mode : 'prompt',
      setupMethods: Array.isArray(twoStep['setup_methods'])
        ? strings(twoStep['setup_methods']).filter((m): m is 'totp' | 'passkey' => m === 'totp' || m === 'passkey')
        : ['totp', 'passkey'],
    },
  };
}

/** The rules from `password_rules`; anything missing keeps today's behaviour (length and the email name). */
export function parseRules(rules: Record<string, unknown>): PasswordRulesInfo {
  const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
  return {
    minLength: num(rules['min_length'], 10),
    maxLength: num(rules['max_length'], 1024),
    requireUppercase: rules['require_uppercase'] === true,
    requireLowercase: rules['require_lowercase'] === true,
    requireNumber: rules['require_number'] === true,
    requireSymbol: rules['require_symbol'] === true,
    blockPersonalInfo: rules['block_personal_info'] !== false,
    blockProjectName: rules['block_project_name'] === true,
    projectName: typeof rules['project_name'] === 'string' ? rules['project_name'] : null,
    breachCheck: rules['breach_check'] !== false,
    historyCount: num(rules['history_count'], 0),
    expiryDays: typeof rules['expiry_days'] === 'number' ? rules['expiry_days'] : null,
    hints: Array.isArray(rules['hints']) ? rules['hints'].filter((x): x is string => typeof x === 'string') : [],
  };
}

/** Where a password is being chosen, for the server check: a sign-in (sign-up, reset, expired), an invitation, or the account page. */
export type PasswordContext = { tx: string; email?: string } | { invitation: string } | { tenant: string };

/**
 * The live checklist's server check (POST /login/password-check): which rules the password breaks
 * and whether it is known from a data breach. Rate-limited by the server; failures are thrown and
 * shown as "couldn't check now".
 */
export function passwordChecker(context: () => PasswordContext): PasswordChecker {
  return async (password) => {
    const body = await apiPost<Record<string, unknown>>('/login/password-check', { ...context(), password });
    const result: PasswordCheckResult = {
      failed: Array.isArray(body['failed']) ? body['failed'].filter((x): x is string => typeof x === 'string') : [],
      breached: typeof body['breached'] === 'boolean' ? body['breached'] : null,
    };
    return result;
  };
}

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

/** The days "Keep me signed in" lasts, from the transaction (null: the app does not offer it). */
function keepDays(value: unknown): number | null {
  const days = (value as { days?: unknown } | null)?.days;
  return typeof days === 'number' && Number.isInteger(days) && days >= 1 && days <= 90 ? days : null;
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
    mfa_required?: boolean; methods?: MfaMethod[]; setup_required?: string; email_hint?: string; password_expired?: boolean;
  }): LoginOutcome {
    if (body.password_expired === true) return { passwordExpired: true };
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
  async transaction(tx: string): Promise<{ clientName: string; signupEnabled: boolean; signup: boolean; providers: FederatedProvider[]; keepSignedInDays: number | null }> {
    const body = await this.call<{ client_name: string; signup_enabled?: boolean; signup?: boolean; providers?: unknown; keep_signed_in?: unknown }>(
      `/login/transaction?tx=${encodeURIComponent(tx)}`);
    return {
      clientName: body.client_name, signupEnabled: body.signup_enabled === true, signup: body.signup === true, providers: providerList(body.providers),
      keepSignedInDays: keepDays(body.keep_signed_in),
    };
  }

  /** "Keep me signed in" for this sign-in (only when the app offers it); sent before the first step. */
  async keepSignedIn(tx: string, keep: boolean): Promise<void> {
    await this.post('/login/keep-signed-in', { tx, keep });
  }

  /**
   * The project's sign-in policy for this page: which methods to show and the password rules. Null
   * when the server does not say (then the page shows everything, as before).
   */
  async policy(tx: string): Promise<LoginPolicy | null> {
    try {
      return parsePolicy(await this.call<Record<string, unknown>>(`/login/policy?tx=${encodeURIComponent(tx)}`));
    } catch (err) {
      if (err instanceof LoginError && err.code === 'login_expired') throw err;
      return null;
    }
  }

  /** Emails a one-time sign-in code (the same answer whether or not the address has an account). */
  async requestEmailCode(tx: string, email: string): Promise<void> {
    await this.post('/login/email-code/request', { tx, email });
  }

  /** Signs in with the emailed code; a second step may follow. */
  async verifyEmailCode(tx: string, email: string, code: string): Promise<LoginOutcome> {
    return this.outcome(await this.post('/login/email-code/verify', { tx, email, code }));
  }

  /** Replaces an expired password (after the old one was accepted) and carries on signing in. */
  async changeExpiredPassword(tx: string, password: string): Promise<LoginOutcome> {
    return this.outcome(await this.post('/login/password/change', { tx, password }));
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
  async completeSignup(tx: string, account: { email: string; code: string; password: string | null; name: string }): Promise<LoginOutcome> {
    const { password, ...rest } = account;
    // A passwordless project's sign-up sends no password at all.
    return this.outcome(await this.post('/login/signup/complete', { tx, ...rest, ...(password === null ? {} : { password }) }));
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
