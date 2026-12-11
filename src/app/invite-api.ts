import { apiPost, LoginError, parsePolicy, type LoginPolicy } from './login-api';

/** What the invitation is for, shown before the person chooses a password. */
export interface Invitation {
  email: string;
  name: string | null;
  tenantName: string;
  tenantSlug: string;
  expiresAt: string;
}

/** After the password is set: on to the account page, or first the offer to add a passkey. */
export type InviteOutcome = { redirectTo: string } | { enrollToken: string } | { signInLater: true };

/** Invitation tokens are prefixed opaque strings; anything else is not worth a request. */
const TOKEN = /^[A-Za-z0-9_-]{20,200}$/;

/** The token from the link (`/invite#<token>`), or null when there is none that could be valid. */
export function tokenFromHash(hash: string): string | null {
  const token = hash.replace(/^#/, '').trim();
  return TOKEN.test(token) ? token : null;
}

/** True when the server refused the invitation itself (wrong, used, withdrawn or expired). */
export const isInvalidInvitation = (err: unknown) => err instanceof LoginError && err.data['error'] === 'invalid_invitation';

function safeRedirect(value: unknown): string {
  try {
    const url = new URL(String(value));
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.toString();
  } catch {
    // fall through
  }
  throw new LoginError('unknown');
}

/** POST /login/invitation/lookup {token} */
export async function lookupInvitation(token: string): Promise<Invitation> {
  const body = await apiPost<{ email: string; name?: string | null; tenant_name: string; tenant_slug: string; expires_at: string }>(
    '/login/invitation/lookup', { token });
  return { email: body.email, name: body.name ?? null, tenantName: body.tenant_name, tenantSlug: body.tenant_slug, expiresAt: body.expires_at };
}

/**
 * POST /login/invitation/policy {token}: the project's sign-in methods and password rules, for the
 * form. Null when the server does not say (the form then asks for a password, as before).
 */
export async function invitationPolicy(token: string): Promise<LoginPolicy | null> {
  try {
    return parsePolicy(await apiPost<Record<string, unknown>>('/login/invitation/policy', { token }));
  } catch {
    return null;
  }
}

/**
 * POST /login/invitation/accept {token, password}: sets the password (none in a passwordless
 * project: `password` null), activates the account and signs it in.
 */
export async function acceptInvitation(token: string, password: string | null): Promise<InviteOutcome> {
  const body = await apiPost<{ redirect_to?: string; enroll_token?: string; mfa_required?: boolean }>(
    '/login/invitation/accept', password === null ? { token } : { token, password });
  if (body.enroll_token) return { enrollToken: body.enroll_token };
  if (body.redirect_to) return { redirectTo: safeRedirect(body.redirect_to) };
  // A second step is owed (not expected for a new account): the account works, so sign in from an app.
  return { signInLater: true };
}
