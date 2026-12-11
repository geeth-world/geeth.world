import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { apiCall, apiPost, federatedStartUrl, LoginApi, LoginError } from './login-api';
import { API_ORIGIN, fail, fakeApi, offline, ok } from '../testing/fake-api';

/** Leading zero bits of SHA-256(challenge + ":" + nonce), to check a "not a robot" answer. */
async function zeroBits(challenge: string, nonce: string): Promise<number> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${challenge}:${nonce}`)));
  let bits = 0;
  for (const byte of hash) {
    if (byte === 0) bits += 8;
    else return bits + Math.clz32(byte) - 24;
  }
  return bits;
}

async function rejection(promise: Promise<unknown>): Promise<LoginError> {
  try {
    await promise;
  } catch (err) {
    return err as LoginError;
  }
  throw new Error('expected the call to fail');
}

describe('LoginError', () => {
  it('carries the code, the server explanation and the error body', () => {
    const err = new LoginError('weak_password', 'Use at least 10 characters.', { error: 'weak_password' });
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe('weak_password');
    expect(err.code).toBe('weak_password');
    expect(err.description).toBe('Use at least 10 characters.');
    expect(err.data).toEqual({ error: 'weak_password' });
  });

  it('has no explanation and empty data by default', () => {
    const err = new LoginError('network');
    expect(err.description).toBeUndefined();
    expect(err.data).toEqual({});
  });
});

describe('apiCall', () => {
  it('calls the auth server with cookies, CORS and no caching', async () => {
    const api = fakeApi({ 'GET /account/overview': ok({ hello: 'world' }) });
    expect(await apiCall('/account/overview?tenant=acme')).toEqual({ hello: 'world' });
    const [request] = api.requests;
    expect(request!.url).toBe(`${API_ORIGIN}/account/overview?tenant=acme`);
    expect(request!.init).toMatchObject({ credentials: 'include', mode: 'cors', cache: 'no-store' });
  });

  it('always sends the cookies, whatever the caller passed', async () => {
    const api = fakeApi({ 'GET /x': ok() });
    await apiCall('/x', { credentials: 'omit', cache: 'default' });
    expect(api.requests[0]!.init).toMatchObject({ credentials: 'include', cache: 'no-store' });
  });

  it('returns an empty object when a success has no JSON body', async () => {
    fakeApi({ 'POST /x': { status: 200, text: '' } });
    expect(await apiCall('/x', { method: 'POST' })).toEqual({});
  });

  it('turns a failed connection into a "network" error', async () => {
    fakeApi({ 'GET /x': offline });
    const err = await rejection(apiCall('/x'));
    expect(err).toBeInstanceOf(LoginError);
    expect(err.code).toBe('network');
  });

  it('turns a known server error into its code, with the explanation and the body', async () => {
    fakeApi({ 'POST /x': fail(400, 'weak_password', { error_description: 'Too short.', min_length: 10 }) });
    const err = await rejection(apiCall('/x', { method: 'POST' }));
    expect(err.code).toBe('weak_password');
    expect(err.description).toBe('Too short.');
    expect(err.data).toEqual({ error: 'weak_password', error_description: 'Too short.', min_length: 10 });
  });

  it('knows the "second step required" error', async () => {
    fakeApi({ 'POST /x': fail(403, 'second_factor_required') });
    expect((await rejection(apiCall('/x', { method: 'POST' }))).code).toBe('second_factor_required');
  });

  it('knows the two-step set-up errors', async () => {
    fakeApi({ 'POST /x': [fail(403, 'mfa_setup_required'), fail(400, 'setup_expired')] });
    expect((await rejection(apiCall('/x', { method: 'POST' }))).code).toBe('mfa_setup_required');
    expect((await rejection(apiCall('/x', { method: 'POST' }))).code).toBe('setup_expired');
  });

  it('reports an error code it does not know as "unknown", keeping the body', async () => {
    fakeApi({ 'GET /x': fail(400, 'capture_expired') });
    const err = await rejection(apiCall('/x'));
    expect(err.code).toBe('unknown');
    expect(err.data['error']).toBe('capture_expired');
  });

  it('reports an error page that is not JSON as "unknown"', async () => {
    fakeApi({ 'GET /x': { status: 502, text: '<html>Bad gateway</html>' } });
    const err = await rejection(apiCall('/x'));
    expect(err.code).toBe('unknown');
    expect(err.description).toBeUndefined();
    expect(err.data).toEqual({});
  });

  it('ignores an explanation that is not text', async () => {
    fakeApi({ 'GET /x': fail(400, 'invalid_code', { error_description: { nested: true } }) });
    expect((await rejection(apiCall('/x'))).description).toBeUndefined();
  });
});

describe('apiPost', () => {
  it('sends the payload as JSON', async () => {
    const api = fakeApi({ 'POST /account/totp/setup': ok({ secret: 'S' }) });
    expect(await apiPost('/account/totp/setup', { tenant: 'acme' })).toEqual({ secret: 'S' });
    const [request] = api.requests;
    expect(request!.method).toBe('POST');
    expect(request!.init.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(request!.body).toEqual({ tenant: 'acme' });
  });
});

describe('LoginApi', () => {
  const service = () => TestBed.inject(LoginApi);

  describe('transaction', () => {
    it('reads the app name and the sign-up settings', async () => {
      const api = fakeApi({ 'GET /login/transaction': ok({ client_name: 'Art Studio', signup_enabled: true, signup: true }) });
      expect(await service().transaction('a b&c')).toEqual({ clientName: 'Art Studio', signupEnabled: true, signup: true, providers: [], keepSignedInDays: null });
      expect(api.requests[0]!.path).toBe('/login/transaction?tx=a%20b%26c');
    });

    it('offers sign-up only when the server says exactly true', async () => {
      fakeApi({ 'GET /login/transaction': ok({ client_name: 'Art Studio', signup_enabled: 'yes', signup: 1 }) });
      expect(await service().transaction('tx1')).toEqual({ clientName: 'Art Studio', signupEnabled: false, signup: false, providers: [], keepSignedInDays: null });
    });

    it('lists the identity providers to offer, dropping anything malformed', async () => {
      fakeApi({ 'GET /login/transaction': ok({ client_name: 'Art Studio', providers: [
        { id: 'google', name: 'Google', type: 'google' }, { id: 'acme', name: 'Acme SSO', type: 'oidc' },
        { id: 'x', name: 'Odd', type: 'saml' }, { id: 7, name: 'Bad', type: 'oidc' }, null, 'google',
      ] }) });
      expect((await service().transaction('tx1')).providers).toEqual([
        { id: 'google', name: 'Google', type: 'google' }, { id: 'acme', name: 'Acme SSO', type: 'oidc' },
      ]);
      fakeApi({ 'GET /login/transaction': ok({ client_name: 'Art Studio', providers: 'google' }) });
      expect((await service().transaction('tx1')).providers).toEqual([]);
    });
  });

  describe('identity providers', () => {
    it('builds the start address at the auth server, with the email as a hint when known', () => {
      expect(federatedStartUrl('t x', 'google')).toBe(`${API_ORIGIN}/login/federated/start?tx=t+x&provider=google`);
      expect(federatedStartUrl('tx1', 'acme', 'ada@acme.com')).toBe(`${API_ORIGIN}/login/federated/start?tx=tx1&provider=acme&login_hint=ada%40acme.com`);
    });

    it('asks which provider an email signs in with (home-realm discovery)', async () => {
      const api = fakeApi({ 'POST /login/federated/discover': [ok({ provider: { id: 'acme', name: 'Acme SSO', type: 'oidc' } }), ok({ provider: null })] });
      expect(await service().discoverRealm('tx1', 'ada@acme.com')).toEqual({ id: 'acme', name: 'Acme SSO', type: 'oidc' });
      expect(api.requests[0]!.body).toEqual({ tx: 'tx1', email: 'ada@acme.com' });
      expect(await service().discoverRealm('tx1', 'ada@gmail.com')).toBeNull();
    });

    it('finishes the provider sign-in: back to the app, or on to a second step', async () => {
      const api = fakeApi({ 'POST /login/federated/complete': [ok({ redirect_to: 'https://art.example/cb?code=1' }), ok({ mfa_required: true, methods: ['totp'] })] });
      expect(await service().completeFederated('tx1')).toEqual({ redirectTo: 'https://art.example/cb?code=1' });
      expect(api.requests[0]!.body).toEqual({ tx: 'tx1' });
      expect(await service().completeFederated('tx1')).toEqual({ mfa: ['totp'] });
    });
  });

  describe('sign-in outcomes', () => {
    it('goes back to the app after a password sign-in', async () => {
      const api = fakeApi({ 'POST /login/password': ok({ redirect_to: 'https://art.example/cb?code=1' }) });
      expect(await service().passwordLogin('tx1', 'ada@example.com', 'pw')).toEqual({ redirectTo: 'https://art.example/cb?code=1' });
      expect(api.requests[0]!.body).toEqual({ tx: 'tx1', email: 'ada@example.com', password: 'pw' });
    });

    it('refuses to send the browser to a link that is not http or https', async () => {
      fakeApi({ 'POST /login/password': ok({ redirect_to: 'javascript:alert(1)' }) });
      expect((await rejection(service().passwordLogin('tx1', 'a@b.c', 'pw'))).code).toBe('unknown');
    });

    it('fails when the server sends no usable link', async () => {
      fakeApi({ 'POST /login/password': [ok({}), ok({ redirect_to: '/relative' })] });
      await expect(service().passwordLogin('tx1', 'a@b.c', 'pw')).rejects.toThrow();
      await expect(service().passwordLogin('tx1', 'a@b.c', 'pw')).rejects.toThrow();
    });

    it('offers a passkey first when the server sends an enroll token', async () => {
      fakeApi({ 'POST /login/password': [ok({ enroll_token: 'e1' }), ok({ enroll_token: 'e2', enroll_required: 'device_key' })] });
      expect(await service().passwordLogin('tx1', 'a@b.c', 'pw')).toEqual({ enrollToken: 'e1', deviceKeyRequired: false });
      expect(await service().passwordLogin('tx1', 'a@b.c', 'pw')).toEqual({ enrollToken: 'e2', deviceKeyRequired: true });
    });

    it('says when two-step set-up is offered or required after signing in, and ignores values it does not know', async () => {
      fakeApi({
        'POST /login/password': [
          ok({ enroll_token: 'e1', mfa_setup: 'offered' }),
          ok({ enroll_token: 'e2', mfa_setup: 'required' }),
          ok({ enroll_token: 'e3', mfa_setup: 'something-new' }),
        ],
      });
      expect(await service().passwordLogin('tx1', 'a@b.c', 'pw')).toEqual({ enrollToken: 'e1', deviceKeyRequired: false, setup: 'offered' });
      expect(await service().passwordLogin('tx1', 'a@b.c', 'pw')).toEqual({ enrollToken: 'e2', deviceKeyRequired: false, setup: 'required' });
      expect(await service().passwordLogin('tx1', 'a@b.c', 'pw')).toEqual({ enrollToken: 'e3', deviceKeyRequired: false });
    });

    it('passes on that an emailed code comes before set-up, with the masked address it will go to', async () => {
      fakeApi({
        'POST /login/password': [
          ok({ mfa_required: true, methods: ['email'], setup_required: 'two_step', email_hint: 'a***@example.com' }),
          ok({ mfa_required: true, methods: ['email'], setup_required: 'security_key', email_hint: 'r***' }),
          ok({ mfa_required: true, methods: ['email'], setup_required: 'unknown' }),
        ],
      });
      expect(await service().passwordLogin('tx1', 'a@b.c', 'pw')).toEqual({ mfa: ['email'], setupRequired: 'two_step', emailHint: 'a***@example.com' });
      expect(await service().passwordLogin('tx1', 'a@b.c', 'pw')).toEqual({ mfa: ['email'], setupRequired: 'security_key', emailHint: 'r***' });
      expect(await service().passwordLogin('tx1', 'a@b.c', 'pw')).toEqual({ mfa: ['email'] });
    });

    it('asks for the second step before anything else', async () => {
      fakeApi({
        'POST /login/password': [
          ok({ mfa_required: true, methods: ['push', 'totp'], enroll_token: 'e1', redirect_to: 'https://art.example' }),
          ok({ mfa_required: true }),
        ],
      });
      expect(await service().passwordLogin('tx1', 'a@b.c', 'pw')).toEqual({ mfa: ['push', 'totp'] });
      expect(await service().passwordLogin('tx1', 'a@b.c', 'pw')).toEqual({ mfa: [] });
    });
  });

  describe('endpoints', () => {
    it('sends each sign-in step to its endpoint with the right fields', async () => {
      const done = ok({ redirect_to: 'https://art.example/' });
      const api = fakeApi({
        'POST /login/signup/request': ok(),
        'POST /login/signup/complete': done,
        'POST /login/passkey/options': ok({ challenge: 'AA' }),
        'POST /login/passkey': done,
        'POST /login/passkey/register/options': ok({ challenge: 'AQ' }),
        'POST /login/passkey/register': ok(),
        'POST /login/mfa/email/send': ok({ sent_to: 'a***@example.com' }),
        'POST /login/mfa/push/start': ok({ number: 42 }),
        'GET /login/mfa/push/status': ok({ status: 'approved' }),
        'POST /login/mfa/verify': done,
        'POST /login/password-reset/request': ok(),
        'POST /login/password-reset/complete': done,
        'POST /login/passkey/confirm/send': ok({ sent_to: 'a***@example.com' }),
        'POST /login/passkey/confirm/verify': ok(),
        'POST /login/setup/totp': ok({ secret: 'JBSWY3DPEHPK3PXP', otpauth_uri: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP' }),
        'POST /login/setup/totp/confirm': ok({ recovery_codes: ['AAAA-BBBB-CCCC'] }),
        'POST /login/continue': ok({ redirect_to: 'https://art.example/next' }),
      });
      const login = service();
      const back = { redirectTo: 'https://art.example/' };

      expect(await login.requestSignup('tx1', 'ada@example.com')).toBeUndefined();
      expect(await login.completeSignup('tx1', { email: 'ada@example.com', code: '123456', password: 'pw', name: 'Ada' })).toEqual(back);
      expect(await login.passkeyOptions('tx1')).toEqual({ challenge: 'AA' });
      expect(await login.passkeyLogin('tx1', { id: 'c' })).toEqual(back);
      expect(await login.registerOptions('e1')).toEqual({ challenge: 'AQ' });
      expect(await login.register('e1', { id: 'c' })).toBeUndefined();
      expect(await login.sendMfaEmail('tx1')).toBe('a***@example.com');
      expect(await login.startPush('tx1')).toBe(42);
      expect(await login.pushStatus('tx 1')).toBe('approved');
      expect(await login.verifyMfa('tx1', 'totp', '123456')).toEqual(back);
      expect(await login.requestPasswordReset('tx1', 'ada@example.com')).toBeUndefined();
      expect(await login.completePasswordReset('tx1', 'ada@example.com', '123456', 'new pw')).toEqual(back);
      expect(await login.sendConfirmCode('e1')).toBe('a***@example.com');
      expect(await login.verifyConfirmCode('e1', '654321')).toBeUndefined();
      expect(await login.setupTotp('e1')).toEqual({ secret: 'JBSWY3DPEHPK3PXP', otpauthUri: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP' });
      expect(await login.confirmTotpSetup('e1', '123456')).toEqual(['AAAA-BBBB-CCCC']);
      expect(await login.continueToApp('e1')).toBe('https://art.example/next');

      expect(api.requests.map((r) => [r.method, r.path, r.body])).toEqual([
        ['POST', '/login/signup/request', { tx: 'tx1', email: 'ada@example.com' }],
        ['POST', '/login/signup/complete', { tx: 'tx1', email: 'ada@example.com', code: '123456', password: 'pw', name: 'Ada' }],
        ['POST', '/login/passkey/options', { tx: 'tx1' }],
        ['POST', '/login/passkey', { tx: 'tx1', credential: { id: 'c' } }],
        ['POST', '/login/passkey/register/options', { enroll_token: 'e1' }],
        ['POST', '/login/passkey/register', { enroll_token: 'e1', credential: { id: 'c' } }],
        ['POST', '/login/mfa/email/send', { tx: 'tx1' }],
        ['POST', '/login/mfa/push/start', { tx: 'tx1' }],
        ['GET', '/login/mfa/push/status?tx=tx%201', undefined],
        ['POST', '/login/mfa/verify', { tx: 'tx1', method: 'totp', code: '123456' }],
        ['POST', '/login/password-reset/request', { tx: 'tx1', email: 'ada@example.com' }],
        ['POST', '/login/password-reset/complete', { tx: 'tx1', email: 'ada@example.com', code: '123456', password: 'new pw' }],
        ['POST', '/login/passkey/confirm/send', { enroll_token: 'e1' }],
        ['POST', '/login/passkey/confirm/verify', { enroll_token: 'e1', code: '654321' }],
        ['POST', '/login/setup/totp', { enroll_token: 'e1' }],
        ['POST', '/login/setup/totp/confirm', { enroll_token: 'e1', code: '123456' }],
        ['POST', '/login/continue', { enroll_token: 'e1' }],
      ]);
    });

    it('says when the person chose "Later" on the two-step set-up offer', async () => {
      const api = fakeApi({ 'POST /login/continue': ok({ redirect_to: 'https://art.example/next' }) });
      expect(await service().continueToApp('e1', { later: true })).toBe('https://art.example/next');
      expect(api.requests[0]!.body).toEqual({ enroll_token: 'e1', later: true });
    });

    it('refuses an unsafe link when continuing to the app', async () => {
      fakeApi({ 'POST /login/continue': ok({ redirect_to: 'data:text/html,hi' }) });
      expect((await rejection(service().continueToApp('e1'))).code).toBe('unknown');
    });
  });

  describe('"not a robot" check', () => {
    const challenge = (extra: Record<string, unknown> = {}) => fail(403, 'challenge_required', { challenge: 'c.h.a.l', difficulty: 6, ...extra });

    it('does the work and sends the request again with the answer', async () => {
      const api = fakeApi({ 'POST /login/password': [challenge(), ok({ redirect_to: 'https://art.example/' })] });
      expect(await service().passwordLogin('tx1', 'a@b.c', 'pw')).toEqual({ redirectTo: 'https://art.example/' });

      const [first, second] = api.sent('POST /login/password');
      expect(first!.body).toEqual({ tx: 'tx1', email: 'a@b.c', password: 'pw' });
      const pow = second!.body!['pow'] as { challenge: string; nonce: string };
      expect(second!.body).toMatchObject({ tx: 'tx1', email: 'a@b.c', password: 'pw' });
      expect(pow.challenge).toBe('c.h.a.l');
      expect(await zeroBits('c.h.a.l', pow.nonce)).toBeGreaterThanOrEqual(6);
    });

    it('shows the status line only while it works', async () => {
      const login = service();
      let duringRetry: boolean | undefined;
      fakeApi({
        'POST /login/password-reset/request': [challenge(), () => ((duringRetry = login.checkingRobot()), ok())],
      });
      expect(login.checkingRobot()).toBe(false);
      await login.requestPasswordReset('tx1', 'a@b.c');
      expect(duringRetry).toBe(true);
      expect(login.checkingRobot()).toBe(false);
    });

    it('clears the status line when the second attempt fails too', async () => {
      const login = service();
      fakeApi({ 'POST /login/password': [challenge(), fail(401, 'invalid_credentials')] });
      expect((await rejection(login.passwordLogin('tx1', 'a@b.c', 'pw'))).code).toBe('invalid_credentials');
      expect(login.checkingRobot()).toBe(false);
    });

    it('tries only once: a second challenge is reported as an error', async () => {
      const api = fakeApi({ 'POST /login/signup/request': challenge() });
      expect((await rejection(service().requestSignup('tx1', 'a@b.c'))).code).toBe('challenge_required');
      expect(api.requests).toHaveLength(2);
    });

    it.each([
      ['too hard for a browser', { difficulty: 25 }],
      ['not a whole number', { difficulty: 4.5 }],
      ['missing its difficulty', { difficulty: undefined }],
      ['missing its challenge', { challenge: '' }],
    ])('gives up without working when the challenge is %s', async (_, extra) => {
      const login = service();
      const api = fakeApi({ 'POST /login/password': challenge(extra) });
      expect((await rejection(login.passwordLogin('tx1', 'a@b.c', 'pw'))).code).toBe('unknown');
      expect(api.requests).toHaveLength(1);
      expect(login.checkingRobot()).toBe(false);
    });

    it('answers a challenge that needs no work with the first nonce', async () => {
      const api = fakeApi({ 'POST /login/password': [challenge({ difficulty: 0 }), ok({ redirect_to: 'https://art.example/' })] });
      await service().passwordLogin('tx1', 'a@b.c', 'pw');
      expect(api.requests[1]!.body!['pow']).toEqual({ challenge: 'c.h.a.l', nonce: '0' });
    });

    it('does not answer challenges on plain reads', async () => {
      const api = fakeApi({ 'GET /login/mfa/push/status': challenge() });
      expect((await rejection(service().pushStatus('tx1'))).code).toBe('challenge_required');
      expect(api.requests).toHaveLength(1);
    });

    it('passes other errors straight through, without retrying', async () => {
      const api = fakeApi({ 'POST /login/password': fail(429, 'too_many_attempts') });
      expect((await rejection(service().passwordLogin('tx1', 'a@b.c', 'pw'))).code).toBe('too_many_attempts');
      expect(api.requests).toHaveLength(1);
    });
  });
});
