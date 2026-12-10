import { describe, expect, it } from 'vitest';
import { acceptInvitation, isInvalidInvitation, lookupInvitation, tokenFromHash } from './invite-api';
import { LoginError } from './login-api';
import { fail, fakeApi, ok } from '../testing/fake-api';

const TOKEN = 'sso_iv_4Qm3x8ZtYb2Lk9WcPd7Rn1Hs6Jf0Gv5Ue3Ta8Oy2Ix_1a2B3c';

describe('tokenFromHash', () => {
  it('reads the token from the link fragment', () => {
    expect(tokenFromHash(`#${TOKEN}`)).toBe(TOKEN);
    expect(tokenFromHash(TOKEN)).toBe(TOKEN);
  });

  it('gives nothing for a missing or mangled token', () => {
    for (const hash of ['', '#', '#short', '#has spaces in it but is long enough', `#${TOKEN}<script>`, `#${'a'.repeat(201)}`]) {
      expect(tokenFromHash(hash), hash).toBeNull();
    }
  });
});

describe('lookupInvitation', () => {
  it('posts the token and returns who is invited where', async () => {
    const api = fakeApi({
      'POST /login/invitation/lookup': ok({ email: 'ada@example.com', name: 'Ada', tenant_name: 'Acme', tenant_slug: 'acme', expires_at: '2026-12-17T10:00:00Z' }),
    });
    expect(await lookupInvitation(TOKEN)).toEqual({
      email: 'ada@example.com', name: 'Ada', tenantName: 'Acme', tenantSlug: 'acme', expiresAt: '2026-12-17T10:00:00Z',
    });
    expect(api.requests[0]!.body).toEqual({ token: TOKEN });
    expect(api.requests[0]!.init.credentials).toBe('include');
  });

  it('reads a missing name as none', async () => {
    fakeApi({ 'POST /login/invitation/lookup': ok({ email: 'a@example.com', tenant_name: 'Acme', tenant_slug: 'acme', expires_at: 'x' }) });
    expect((await lookupInvitation(TOKEN)).name).toBeNull();
  });

  it('tells an invalid invitation apart from other failures', async () => {
    fakeApi({ 'POST /login/invitation/lookup': fail(400, 'invalid_invitation', { error_description: 'No longer valid.' }) });
    const err = await lookupInvitation(TOKEN).catch((e: unknown) => e);
    expect(isInvalidInvitation(err)).toBe(true);
    expect((err as LoginError).description).toBe('No longer valid.');
    expect(isInvalidInvitation(new LoginError('network'))).toBe(false);
    expect(isInvalidInvitation(new Error('x'))).toBe(false);
  });
});

describe('acceptInvitation', () => {
  it('posts the token and the password', async () => {
    const api = fakeApi({ 'POST /login/invitation/accept': ok({ enroll_token: 'e1' }) });
    expect(await acceptInvitation(TOKEN, 'a long new password')).toEqual({ enrollToken: 'e1' });
    expect(api.requests[0]!.body).toEqual({ token: TOKEN, password: 'a long new password' });
  });

  it('goes on to the account page when no passkey is offered', async () => {
    fakeApi({ 'POST /login/invitation/accept': ok({ redirect_to: 'http://localhost:7000/account?tenant=acme&welcome=1' }) });
    expect(await acceptInvitation(TOKEN, 'pw')).toEqual({ redirectTo: 'http://localhost:7000/account?tenant=acme&welcome=1' });
  });

  it('refuses to follow a redirect that is not a web address', async () => {
    fakeApi({ 'POST /login/invitation/accept': ok({ redirect_to: 'javascript:alert(1)' }) });
    await expect(acceptInvitation(TOKEN, 'pw')).rejects.toBeInstanceOf(LoginError);
  });

  it('asks the person to sign in later when a second step is still owed', async () => {
    fakeApi({ 'POST /login/invitation/accept': ok({ mfa_required: true, methods: ['email'] }) });
    expect(await acceptInvitation(TOKEN, 'pw')).toEqual({ signInLater: true });
  });

  it('passes the password rule that failed on to the page', async () => {
    fakeApi({ 'POST /login/invitation/accept': fail(400, 'weak_password', { error_description: 'Use at least 10 characters.' }) });
    const err = (await acceptInvitation(TOKEN, 'short').catch((e: unknown) => e)) as LoginError;
    expect([err.code, err.description]).toEqual(['weak_password', 'Use at least 10 characters.']);
  });
});
