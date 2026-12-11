import { TestBed } from '@angular/core/testing';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { App, browser } from './app';
import { fail, fakeApi, held, offline, ok } from '../testing/fake-api';
import { ASSERTION_JSON, assertionCredential, attestationCredential, stubWebAuthn } from '../testing/webauthn';

const TX = { client_name: 'Art Studio', signup_enabled: true };
const BACK = 'https://art.example/callback?code=c1';
const back = () => ok({ redirect_to: BACK });

const REQUEST_OPTIONS = { challenge: 'AQID', rpId: 'geeth.world', timeout: 60_000, userVerification: 'preferred', allowCredentials: [] };
const CREATION_OPTIONS = {
  challenge: 'BAUG',
  rp: { id: 'geeth.world', name: 'geeth.world' },
  user: { id: 'Bw', name: 'ada@example.com', displayName: 'Ada' },
  pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
  authenticatorSelection: { residentKey: 'required' },
  attestation: 'none',
  excludeCredentials: [],
  timeout: 60_000,
};

const cancelled = () => new DOMException('The operation was cancelled.', 'NotAllowedError');
const bytes = (value: BufferSource | undefined) => Array.from(new Uint8Array(value as ArrayBuffer));

async function render(routes: Parameters<typeof fakeApi>[0] = {}, search = '?tx=tx1') {
  const assign = vi.spyOn(browser, 'assign').mockImplementation(() => undefined);
  const api = fakeApi({ 'GET /login/transaction': ok(TX), ...routes });
  history.replaceState(null, '', `/${search}`);
  const fixture = TestBed.createComponent(App);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;

  const button = (label: string) => {
    const found = [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === label);
    if (!found) throw new Error(`no "${label}" button in: ${el.textContent!.replace(/\s+/g, ' ')}`);
    return found;
  };
  const input = (selector: string) => el.querySelector<HTMLInputElement>(selector)!;
  return {
    fixture, el, api, assign, button, input,
    text: () => el.textContent!.replace(/\s+/g, ' '),
    heading: () => el.querySelector('h1')?.textContent?.trim(),
    alert: () => el.querySelector('[role="alert"]')?.textContent?.trim() ?? null,
    /** Types into the given fields (by CSS selector). */
    fill(values: Record<string, string>) {
      for (const [selector, value] of Object.entries(values)) input(selector).value = value;
    },
    async click(label: string) {
      button(label).click();
      await fixture.whenStable();
    },
  };
}

type Page = Awaited<ReturnType<typeof render>>;

async function signIn(page: Page, email = 'ada@example.com', password = 'correct horse') {
  page.fill({ '#email': email, '#password': password });
  await page.click('Sign in');
}

/** Push approval polls with setTimeout; faking it keeps the polls under the test's control. */
const fakeTimeouts = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

async function tick(page: Page, ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
  await page.fixture.whenStable();
}

describe('App (sign-in page)', () => {
  describe('opening the page', () => {
    it('says there is nothing to sign in to without a transaction, and calls nobody', async () => {
      const { heading, api } = await render({}, '');
      expect(heading()).toBe('Nothing to sign in to');
      expect(api.requests).toEqual([]);
    });

    it('shows "Loading…" until the sign-in details arrive', async () => {
      const reply = held(ok(TX));
      const { fixture, el, heading } = await render({ 'GET /login/transaction': reply.route });
      expect(el.querySelector('[role="status"]')!.textContent).toBe('Loading…');
      reply.release();
      await vi.waitFor(() => expect(heading()).toBe('Sign in'));
      await fixture.whenStable();
    });

    it('shows the sign-in form for the app', async () => {
      const { api, heading, text, input, el } = await render({}, '?tx=a%20b');
      expect(api.requests[0]!.path).toBe('/login/transaction?tx=a%20b');
      expect(heading()).toBe('Sign in');
      expect(text()).toContain('to continue to Art Studio');
      expect(input('#email').getAttribute('autocomplete')).toBe('username webauthn');
      expect(input('#password').type).toBe('password');
      expect(el.textContent).toContain('New here? Create an account');
    });

    it('offers no passkey button in a browser without passkeys', async () => {
      const { el } = await render();
      expect(el.textContent).not.toContain('Sign in with a passkey');
    });

    it('hides "Create an account" when the app does not allow it', async () => {
      const { el } = await render({ 'GET /login/transaction': ok({ client_name: 'Art Studio', signup_enabled: false }) });
      expect(el.textContent).not.toContain('Create an account');
    });

    it('opens on the sign-up form when the app asked for it', async () => {
      const { heading } = await render({ 'GET /login/transaction': ok({ ...TX, signup: true }) });
      expect(heading()).toBe('Create your account');
    });

    it('says the sign-in has expired when the server says so', async () => {
      const { heading, text } = await render({ 'GET /login/transaction': fail(400, 'login_expired') });
      expect(heading()).toBe('Sign-in expired');
      expect(text()).toContain('This sign-in has expired. Go back to the app and sign in again.');
    });

    it('shows the form with an error when the server cannot be reached', async () => {
      const { heading, alert } = await render({ 'GET /login/transaction': offline });
      expect(heading()).toBe('Sign in');
      expect(alert()).toBe("Can't reach geeth.world. Check your connection and try again.");
    });
  });

  describe('password sign-in', () => {
    it('asks for both fields before calling the server', async () => {
      const page = await render();
      await signIn(page, '  ', 'pw');
      expect(page.alert()).toBe('Enter your email and password.');
      await signIn(page, 'ada@example.com', '');
      expect(page.alert()).toBe('Enter your email and password.');
      expect(page.api.sent('POST /login/password')).toHaveLength(0);
    });

    it('signs in and goes back to the app', async () => {
      const page = await render({ 'POST /login/password': back() });
      await signIn(page, '  ada@example.com ', 'correct horse');
      expect(page.api.sent('POST /login/password')[0]!.body).toEqual({ tx: 'tx1', email: 'ada@example.com', password: 'correct horse' });
      expect(page.heading()).toBe('Signed in');
      expect(page.text()).toContain('Taking you back to Art Studio…');
      expect(page.assign).toHaveBeenCalledWith(BACK);
    });

    it('shows "Signing in…" and disables the form while it waits', async () => {
      const reply = held(back());
      const page = await render({ 'POST /login/password': reply.route });
      await signIn(page);
      expect(page.button('Signing in…').disabled).toBe(true);
      expect(page.input('#email').disabled).toBe(true);
      expect(page.input('#password').disabled).toBe(true);
      expect(page.button('Forgot password?').disabled).toBe(true);
      reply.release();
      await vi.waitFor(() => expect(page.assign).toHaveBeenCalled());
      await page.fixture.whenStable();
    });

    it('sends one request when the form is submitted twice', async () => {
      const reply = held(back());
      const page = await render({ 'POST /login/password': reply.route });
      page.fill({ '#email': 'ada@example.com', '#password': 'pw' });
      const form = page.el.querySelector('form')!;
      form.dispatchEvent(new Event('submit', { cancelable: true }));
      form.dispatchEvent(new Event('submit', { cancelable: true }));
      reply.release();
      await vi.waitFor(() => expect(page.assign).toHaveBeenCalled());
      await page.fixture.whenStable();
      expect(page.api.sent('POST /login/password')).toHaveLength(1);
    });

    it('clears the password and keeps the email after a wrong password', async () => {
      const page = await render({ 'POST /login/password': fail(401, 'invalid_credentials') });
      await signIn(page, 'ada@example.com', 'wrong');
      expect(page.alert()).toBe('Email or password is incorrect.');
      expect(page.input('#password').value).toBe('');
      expect(document.activeElement).toBe(page.input('#password'));
      expect(page.input('#email').value).toBe('ada@example.com');
      expect(page.assign).not.toHaveBeenCalled();
    });

    it.each([
      ['too_many_attempts', 'Too many attempts. Wait 15 minutes, then try again.'],
      ['security_key_required', 'This app needs your security key. Choose “Sign in with a passkey” and use your key.'],
      ['something_new', 'Something went wrong. Try again.'],
    ])('explains a %s error', async (code, message) => {
      const page = await render({ 'POST /login/password': fail(400, code) });
      await signIn(page);
      expect(page.alert()).toBe(message);
    });

    it('explains when the "not a robot" answer is not accepted either', async () => {
      const page = await render({ 'POST /login/password': fail(403, 'challenge_required', { challenge: 'c1', difficulty: 1 }) });
      await signIn(page);
      await vi.waitFor(() => expect(page.alert()).toBe('We could not confirm you are not a robot. Try again.'));
      expect(page.api.sent('POST /login/password')).toHaveLength(2);
    });

    it('refuses to follow a link that is not http or https', async () => {
      const page = await render({ 'POST /login/password': ok({ redirect_to: 'javascript:alert(document.cookie)' }) });
      await signIn(page);
      expect(page.alert()).toBe('Something went wrong. Try again.');
      expect(page.assign).not.toHaveBeenCalled();
    });

    it('moves to the expired page when the sign-in runs out', async () => {
      const page = await render({ 'POST /login/password': fail(400, 'login_expired') });
      await signIn(page);
      expect(page.heading()).toBe('Sign-in expired');
    });

    it('says it is checking for robots while it works on a challenge', async () => {
      const retry = held(back());
      const page = await render({
        'POST /login/password': [fail(403, 'challenge_required', { challenge: 'c1', difficulty: 4 }), retry.route],
      });
      await signIn(page);
      await vi.waitFor(() => expect(page.api.sent('POST /login/password')).toHaveLength(2));
      await page.fixture.whenStable();
      expect(page.text()).toContain("Checking you're not a robot. This takes a moment…");
      retry.release();
      await vi.waitFor(() => expect(page.assign).toHaveBeenCalledWith(BACK));
      await page.fixture.whenStable();
      expect(page.text()).not.toContain('not a robot');
    });
  });

  describe('passkey sign-in', () => {
    it('signs in with a passkey', async () => {
      const webauthn = stubWebAuthn();
      webauthn.get.mockResolvedValue(assertionCredential());
      const page = await render({ 'POST /login/passkey/options': ok(REQUEST_OPTIONS), 'POST /login/passkey': back() });
      expect(page.text()).toContain('or use your password');
      await page.click('Sign in with a passkey');
      await vi.waitFor(() => expect(page.assign).toHaveBeenCalledWith(BACK));

      expect(page.api.sent('POST /login/passkey/options')[0]!.body).toEqual({ tx: 'tx1' });
      const options = webauthn.get.mock.calls[0]![0]!;
      expect(options.mediation).toBeUndefined();
      expect(bytes(options.publicKey!.challenge)).toEqual([1, 2, 3]);
      expect(options.publicKey!.rpId).toBe('geeth.world');
      expect(page.api.sent('POST /login/passkey')[0]!.body).toEqual({ tx: 'tx1', credential: ASSERTION_JSON });
    });

    it('stays quiet when the person closes the passkey prompt', async () => {
      const webauthn = stubWebAuthn();
      webauthn.get.mockRejectedValue(cancelled());
      const page = await render({ 'POST /login/passkey/options': ok(REQUEST_OPTIONS) });
      await page.click('Sign in with a passkey');
      expect(page.alert()).toBeNull();
      expect(page.button('Sign in with a passkey').disabled).toBe(false);
      expect(page.api.sent('POST /login/passkey')).toHaveLength(0);
    });

    it('does nothing more when the browser returns no passkey', async () => {
      stubWebAuthn();
      const page = await render({ 'POST /login/passkey/options': ok(REQUEST_OPTIONS) });
      await page.click('Sign in with a passkey');
      expect(page.alert()).toBeNull();
      expect(page.api.sent('POST /login/passkey')).toHaveLength(0);
    });

    it('explains when the server does not accept the passkey', async () => {
      const webauthn = stubWebAuthn();
      webauthn.get.mockResolvedValue(assertionCredential());
      const page = await render({ 'POST /login/passkey/options': ok(REQUEST_OPTIONS), 'POST /login/passkey': fail(400, 'passkey_failed') });
      await page.click('Sign in with a passkey');
      expect(page.alert()).toBe("That passkey didn't work. Try again or use your password.");
    });

    describe('in the email field autofill', () => {
      it('waits for a passkey chosen from the autofill and signs in with it', async () => {
        const webauthn = stubWebAuthn({ autofill: true });
        webauthn.get.mockResolvedValue(assertionCredential());
        const page = await render({ 'POST /login/passkey/options': ok(REQUEST_OPTIONS), 'POST /login/passkey': back() });
        await vi.waitFor(() => expect(page.assign).toHaveBeenCalledWith(BACK));
        await page.fixture.whenStable();
        const options = webauthn.get.mock.calls[0]![0]!;
        expect(options.mediation).toBe('conditional');
        expect(options.signal).toBeInstanceOf(AbortSignal);
        expect(page.api.sent('POST /login/passkey')[0]!.body).toEqual({ tx: 'tx1', credential: ASSERTION_JSON });
      });

      it('is not started in a browser that cannot show passkeys there', async () => {
        const webauthn = stubWebAuthn({ autofill: false });
        const page = await render();
        expect(webauthn.get).not.toHaveBeenCalled();
        expect(page.api.sent('POST /login/passkey/options')).toHaveLength(0);
      });

      it('is not started when the page opens on the sign-up form', async () => {
        const webauthn = stubWebAuthn({ autofill: true });
        await render({ 'GET /login/transaction': ok({ ...TX, signup: true }) });
        expect(webauthn.get).not.toHaveBeenCalled();
      });

      it('is cancelled, quietly, when the person signs in with a password instead', async () => {
        const webauthn = stubWebAuthn({ autofill: true });
        webauthn.get.mockImplementation((options) => new Promise((_, reject) => {
          options!.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }));
        const page = await render({ 'POST /login/passkey/options': ok(REQUEST_OPTIONS), 'POST /login/password': fail(401, 'invalid_credentials') });
        await vi.waitFor(() => expect(webauthn.get).toHaveBeenCalled());
        const signal = webauthn.get.mock.calls[0]![0]!.signal!;
        expect(signal.aborted).toBe(false);
        await signIn(page);
        expect(signal.aborted).toBe(true);
        expect(page.alert()).toBe('Email or password is incorrect.');
      });

      it('is cancelled before the passkey button opens its own prompt', async () => {
        const webauthn = stubWebAuthn({ autofill: true });
        webauthn.get.mockImplementationOnce(() => new Promise(() => undefined));
        const page = await render({ 'POST /login/passkey/options': ok(REQUEST_OPTIONS) });
        await vi.waitFor(() => expect(webauthn.get).toHaveBeenCalledTimes(1));
        await page.click('Sign in with a passkey');
        await vi.waitFor(() => expect(webauthn.get).toHaveBeenCalledTimes(2));
        expect(webauthn.get.mock.calls[0]![0]!.signal!.aborted).toBe(true);
      });

      it('stays quiet when the browser refuses the background request, and the passkey button still works', async () => {
        const webauthn = stubWebAuthn({ autofill: true });
        webauthn.get.mockRejectedValueOnce(new DOMException('The relying party ID is not a registrable domain suffix.', 'SecurityError'));
        const page = await render({ 'POST /login/passkey/options': ok(REQUEST_OPTIONS) });
        await vi.waitFor(() => expect(webauthn.get).toHaveBeenCalledTimes(1));
        await new Promise((resolve) => setTimeout(resolve, 0));
        await page.fixture.whenStable();
        expect(page.alert()).toBeNull();
        await page.click('Sign in with a passkey');
        expect(webauthn.get).toHaveBeenCalledTimes(2);
      });

      it('shows an error when the autofill request fails for a real reason', async () => {
        stubWebAuthn({ autofill: true });
        const page = await render({ 'POST /login/passkey/options': fail(429, 'too_many_attempts') });
        await vi.waitFor(() => expect(page.alert()).toBe('Too many attempts. Wait 15 minutes, then try again.'));
      });
    });
  });

  describe('password reset', () => {
    async function resetPage(routes: Parameters<typeof fakeApi>[0] = {}) {
      const page = await render(routes);
      page.fill({ '#email': ' ada@example.com ' });
      await page.click('Forgot password?');
      return page;
    }

    it('opens with the email already typed', async () => {
      const page = await resetPage();
      expect(page.heading()).toBe('Reset your password');
      expect(page.input('#reset-email').value).toBe('ada@example.com');
    });

    it('asks for the email first', async () => {
      const page = await resetPage();
      page.fill({ '#reset-email': ' ' });
      await page.click('Send code');
      expect(page.alert()).toBe('Enter your email.');
      expect(page.api.sent('POST /login/password-reset/request')).toHaveLength(0);
    });

    it('sends a code, then sets the new password and signs in', async () => {
      const page = await resetPage({ 'POST /login/password-reset/request': ok(), 'POST /login/password-reset/complete': back() });
      await page.click('Send code');
      expect(page.api.sent('POST /login/password-reset/request')[0]!.body).toEqual({ tx: 'tx1', email: 'ada@example.com' });
      expect(page.heading()).toBe('Check your email');
      expect(page.text()).toContain('If ada@example.com has an account, a code is on its way.');

      page.fill({ '#code': ' 123456 ', '#new-password': 'a much better password' });
      await page.click('Set password and sign in');
      expect(page.api.sent('POST /login/password-reset/complete')[0]!.body).toEqual({
        tx: 'tx1', email: 'ada@example.com', code: '123456', password: 'a much better password',
      });
      expect(page.assign).toHaveBeenCalledWith(BACK);
    });

    it('wants the 6-digit code from the email', async () => {
      const page = await resetPage({ 'POST /login/password-reset/request': ok() });
      await page.click('Send code');
      for (const code of ['', '12345', '1234567', 'abcdef']) {
        page.fill({ '#code': code, '#new-password': 'whatever password' });
        await page.click('Set password and sign in');
        expect(page.alert()).toBe('Enter the 6-digit code from the email.');
      }
      expect(page.api.sent('POST /login/password-reset/complete')).toHaveLength(0);
    });

    it("shows the server's password rule when the new password is too weak", async () => {
      const page = await resetPage({
        'POST /login/password-reset/request': ok(),
        'POST /login/password-reset/complete': [
          fail(400, 'weak_password', { error_description: 'This password appears in known data breaches.' }),
          fail(400, 'weak_password'),
        ],
      });
      await page.click('Send code');
      page.fill({ '#code': '123456', '#new-password': 'password123' });
      await page.click('Set password and sign in');
      expect(page.alert()).toBe('This password appears in known data breaches.');
      await page.click('Set password and sign in');
      expect(page.alert()).toBe('Choose a stronger password.');
    });

    it('goes back to the password form when the app needs a second step the email code cannot give', async () => {
      const page = await resetPage({ 'POST /login/password-reset/request': ok(), 'POST /login/password-reset/complete': fail(403, 'second_factor_required') });
      await page.click('Send code');
      page.fill({ '#code': '123456', '#new-password': 'a much better password' });
      await page.click('Set password and sign in');
      expect(page.heading()).toBe('Sign in');
      expect(page.alert()).toBe('This app needs two steps. Sign in with your password, then the code we email you.');
      expect(page.input('#email').value).toBe('ada@example.com');
      expect(page.assign).not.toHaveBeenCalled();
    });

    it('goes straight to the code step with "I already have a code", sending nothing, with the email to check', async () => {
      const page = await resetPage({ 'POST /login/password-reset/complete': back() });
      await page.click('I already have a code');
      expect(page.api.sent('POST /login/password-reset/request')).toHaveLength(0);
      expect(page.heading()).toBe('Enter your code');
      expect(page.text()).not.toContain('a code is on its way');
      expect(page.input('#reset-code-email').value).toBe('ada@example.com');

      page.fill({ '#reset-code-email': ' grace@example.com ', '#code': '654321', '#new-password': 'a much better password' });
      await page.click('Set password and sign in');
      expect(page.api.sent('POST /login/password-reset/complete')[0]!.body).toEqual({
        tx: 'tx1', email: 'grace@example.com', code: '654321', password: 'a much better password',
      });
      expect(page.assign).toHaveBeenCalledWith(BACK);
    });

    it('asks for the email on the code step when none was typed', async () => {
      const page = await render();
      await page.click('Forgot password?');
      await page.click('I already have a code');
      expect(page.input('#reset-code-email').value).toBe('');
      page.fill({ '#code': '654321', '#new-password': 'a much better password' });
      await page.click('Set password and sign in');
      expect(page.alert()).toBe('Enter your email.');
      expect(page.api.sent('POST /login/password-reset/complete')).toHaveLength(0);
    });

    it('can still send a code from the "I already have a code" step, to the email typed there', async () => {
      const page = await resetPage({ 'POST /login/password-reset/request': ok() });
      await page.click('I already have a code');
      page.fill({ '#reset-code-email': 'grace@example.com' });
      await page.click('Send a new code');
      expect(page.heading()).toBe('Reset your password');
      expect(page.input('#reset-email').value).toBe('grace@example.com');
      await page.click('Send code');
      expect(page.heading()).toBe('Check your email');
      expect(page.el.querySelector('#reset-code-email')).toBeNull();
    });

    it('can send a new code, and go back to sign in', async () => {
      const page = await resetPage({ 'POST /login/password-reset/request': ok() });
      await page.click('Send code');
      await page.click('Send a new code');
      expect(page.heading()).toBe('Reset your password');
      expect(page.input('#reset-email').value).toBe('ada@example.com');
      await page.click('Back to sign in');
      expect(page.heading()).toBe('Sign in');
    });
  });

  describe('creating an account', () => {
    async function signupPage(routes: Parameters<typeof fakeApi>[0] = {}) {
      const page = await render(routes);
      page.fill({ '#email': 'ada@example.com' });
      await page.click('New here? Create an account');
      return page;
    }

    it('opens with the email already typed', async () => {
      const page = await signupPage();
      expect(page.heading()).toBe('Create your account');
      expect(page.text()).toContain('to continue to Art Studio');
      expect(page.input('#signup-email').value).toBe('ada@example.com');
    });

    it('asks for the email first', async () => {
      const page = await signupPage();
      page.fill({ '#signup-email': '' });
      await page.click('Send code');
      expect(page.alert()).toBe('Enter your email.');
    });

    it('emails a code, then creates the account and signs in', async () => {
      const page = await signupPage({ 'POST /login/signup/request': ok(), 'POST /login/signup/complete': back() });
      page.fill({ '#signup-name': ' Ada Lovelace ', '#signup-email': ' ada@example.com ' });
      await page.click('Send code');
      expect(page.api.sent('POST /login/signup/request')[0]!.body).toEqual({ tx: 'tx1', email: 'ada@example.com' });
      expect(page.heading()).toBe('Check your email');
      expect(page.text()).toContain('We sent a code to ada@example.com.');
      // A hidden username field lets password managers save the new password under this address.
      expect(page.el.querySelector<HTMLInputElement>('input[name="username"][hidden]')!.value).toBe('ada@example.com');

      page.fill({ '#signup-code': '123456', '#signup-password': 'a long new password' });
      await page.click('Create account');
      expect(page.api.sent('POST /login/signup/complete')[0]!.body).toEqual({
        tx: 'tx1', email: 'ada@example.com', code: '123456', password: 'a long new password', name: 'Ada Lovelace',
      });
      expect(page.assign).toHaveBeenCalledWith(BACK);
    });

    it('checks the code and the password before calling the server', async () => {
      const page = await signupPage({ 'POST /login/signup/request': ok() });
      await page.click('Send code');
      page.fill({ '#signup-code': '12 34', '#signup-password': 'x' });
      await page.click('Create account');
      expect(page.alert()).toBe('Enter the 6-digit code from the email.');
      page.fill({ '#signup-code': '123456', '#signup-password': '' });
      await page.click('Create account');
      expect(page.alert()).toBe('Choose a password.');
      expect(page.api.sent('POST /login/signup/complete')).toHaveLength(0);
    });

    it('puts the cursor back in the password field when the account cannot be created', async () => {
      const page = await signupPage({ 'POST /login/signup/request': ok(), 'POST /login/signup/complete': fail(400, 'weak_password', { error_description: 'Use at least 10 characters.' }) });
      await page.click('Send code');
      page.fill({ '#signup-code': '123456', '#signup-password': 'short' });
      await page.click('Create account');
      expect(page.alert()).toBe('Use at least 10 characters.');
      expect(document.activeElement).toBe(page.input('#signup-password'));
    });

    it('goes back to the password form when the new account needs a second step', async () => {
      const page = await signupPage({ 'POST /login/signup/request': ok(), 'POST /login/signup/complete': fail(403, 'second_factor_required') });
      await page.click('Send code');
      page.fill({ '#signup-code': '123456', '#signup-password': 'a long new password' });
      await page.click('Create account');
      expect(page.heading()).toBe('Sign in');
      expect(page.alert()).toBe('This app needs two steps. Sign in with your password, then the code we email you.');
      expect(page.input('#email').value).toBe('ada@example.com');
    });

    it('explains when sign-up is turned off', async () => {
      const page = await signupPage({ 'POST /login/signup/request': fail(403, 'signup_disabled') });
      await page.click('Send code');
      expect(page.alert()).toBe('New accounts cannot be created here. Ask the app owner for an account.');
      expect(page.heading()).toBe('Create your account');
    });

    it('can send a new code, and go back to sign in', async () => {
      const page = await signupPage({ 'POST /login/signup/request': ok() });
      await page.click('Send code');
      await page.click('Send a new code');
      expect(page.heading()).toBe('Create your account');
      await page.click('Already have an account? Sign in');
      expect(page.heading()).toBe('Sign in');
    });
  });

  describe('second step', () => {
    async function mfaPage(methods: string[], routes: Parameters<typeof fakeApi>[0] = {}) {
      const page = await render({ 'POST /login/password': ok({ mfa_required: true, methods }), ...routes });
      await signIn(page);
      return page;
    }

    it('asks for the authenticator app code and verifies it', async () => {
      const page = await mfaPage(['totp', 'recovery'], { 'POST /login/mfa/verify': back() });
      expect(page.heading()).toBe('Two-step verification');
      expect(page.text()).toContain('Enter the 6-digit code from your authenticator app.');
      expect(page.input('#mfa-code').getAttribute('inputmode')).toBe('numeric');
      page.fill({ '#mfa-code': ' 123456 ' });
      await page.click('Verify');
      expect(page.api.sent('POST /login/mfa/verify')[0]!.body).toEqual({ tx: 'tx1', method: 'totp', code: '123456' });
      expect(page.assign).toHaveBeenCalledWith(BACK);
    });

    it('asks for a code before calling the server', async () => {
      const page = await mfaPage(['totp']);
      await page.click('Verify');
      expect(page.alert()).toBe('Enter the code.');
    });

    it('clears the field after a wrong code', async () => {
      const page = await mfaPage(['totp'], { 'POST /login/mfa/verify': fail(400, 'invalid_code') });
      page.fill({ '#mfa-code': '000000' });
      await page.click('Verify');
      expect(page.alert()).toBe('That code is wrong or has expired. Request a new one.');
      expect(page.input('#mfa-code').value).toBe('');
      expect(document.activeElement).toBe(page.input('#mfa-code'));
    });

    it('switches between the app code and a recovery code', async () => {
      const page = await mfaPage(['totp', 'recovery'], { 'POST /login/mfa/verify': back() });
      await page.click('Use a recovery code instead');
      expect(page.text()).toContain('Enter one of your recovery codes. Each one works once.');
      expect(page.el.querySelector('label[for="mfa-code"]')!.textContent).toBe('Recovery code');
      expect(page.input('#mfa-code').getAttribute('inputmode')).toBe('text');

      await page.click('Use the authenticator app code instead');
      expect(page.text()).toContain('Enter the 6-digit code from your authenticator app.');

      await page.click('Use a recovery code instead');
      page.fill({ '#mfa-code': 'abcd-efgh' });
      await page.click('Verify');
      expect(page.api.sent('POST /login/mfa/verify')[0]!.body).toMatchObject({ method: 'recovery', code: 'abcd-efgh' });
    });

    it('offers only the methods the account has', async () => {
      const page = await mfaPage(['totp']);
      expect(page.text()).not.toContain('recovery code instead');
      expect(page.text()).not.toContain('Approve on your phone instead');
    });

    it('emails a code when email is the second step', async () => {
      const page = await mfaPage(['email'], { 'POST /login/mfa/email/send': ok({ sent_to: 'a***@example.com' }), 'POST /login/mfa/verify': back() });
      expect(page.text()).toContain("Art Studio needs a second step. We'll email you a 6-digit code.");
      expect(page.el.querySelector('#mfa-code')).toBeNull();
      await page.click('Email me a code');
      expect(page.api.sent('POST /login/mfa/email/send')[0]!.body).toEqual({ tx: 'tx1' });
      expect(page.text()).toContain('We emailed a 6-digit code to a***@example.com.');
      page.fill({ '#mfa-code': '424242' });
      await page.click('Verify');
      expect(page.api.sent('POST /login/mfa/verify')[0]!.body).toEqual({ tx: 'tx1', method: 'email', code: '424242' });
    });

    it('falls back to email when the server lists no method', async () => {
      const page = await mfaPage([]);
      expect(page.button('Email me a code')).toBeDefined();
    });

    describe('for an app that needs it, when nothing is set up', () => {
      const SETUP_FIRST = { mfa_required: true, methods: ['email'], setup_required: 'two_step', email_hint: 'a***@example.com' };

      it('explains first, and emails nothing until asked', async () => {
        const page = await render({ 'POST /login/password': ok(SETUP_FIRST) });
        await signIn(page);
        expect(page.heading()).toBe('Set up two-step verification');
        expect(page.text()).toContain(
          "Art Studio needs two-step verification, and you haven't set it up yet. We'll confirm it's you with a code sent to a***@example.com, then you'll set it up.");
        expect(page.api.sent('POST /login/mfa/email/send')).toHaveLength(0);
        expect(page.el.querySelector('#mfa-code')).toBeNull();
      });

      it('sends the code on "Send code", then goes on to set-up after it', async () => {
        const page = await render({
          'POST /login/password': ok(SETUP_FIRST),
          'POST /login/mfa/email/send': ok({ sent_to: 'a***@example.com' }),
          'POST /login/mfa/verify': ok({ enroll_token: 'e1', mfa_setup: 'required' }),
        });
        await signIn(page);
        await page.click('Send code');
        expect(page.api.sent('POST /login/mfa/email/send')[0]!.body).toEqual({ tx: 'tx1' });
        expect(page.text()).toContain('We emailed a 6-digit code to a***@example.com.');
        page.fill({ '#mfa-code': '424242' });
        await page.click('Verify');
        expect(page.heading()).toBe('Set up two-step verification');
        expect(page.text()).toContain('Art Studio needs it before you continue.');
        expect(page.text()).not.toContain('Later');
      });

      it('says a security key comes next for an app that only takes one', async () => {
        const page = await render({ 'POST /login/password': ok({ ...SETUP_FIRST, setup_required: 'security_key', email_hint: 'r***' }) });
        await signIn(page);
        expect(page.text()).toContain("with a code sent to r***, then you'll add your security key.");
      });

      it('keeps the usual wording for someone who has set something up', async () => {
        const page = await mfaPage(['email']);
        expect(page.heading()).toBe('Two-step verification');
        expect(page.button('Email me a code')).toBeDefined();
      });
    });

    it('shows an error when the email cannot be sent', async () => {
      const page = await mfaPage(['email'], { 'POST /login/mfa/email/send': offline });
      await page.click('Email me a code');
      expect(page.alert()).toBe("Can't reach geeth.world. Check your connection and try again.");
    });

    describe('approval on the phone', () => {
      async function pushPage(methods: string[], routes: Parameters<typeof fakeApi>[0]) {
        const page = await render({ 'POST /login/password': ok({ mfa_required: true, methods }), ...routes });
        fakeTimeouts();
        await signIn(page);
        await tick(page, 0); // the request goes out right after the sign-in step finishes
        return page;
      }

      it('sends the request straight away and shows the number to tap', async () => {
        const page = await pushPage(['push', 'totp'], { 'POST /login/mfa/push/start': ok({ number: 47 }), 'GET /login/mfa/push/status': ok({ status: 'pending' }) });
        expect(page.api.sent('POST /login/mfa/push/start')[0]!.body).toEqual({ tx: 'tx1' });
        expect(page.el.querySelector('.push-number')!.textContent).toBe('47');
        expect(page.text()).toContain('Waiting for your phone…');
        expect(page.text()).toContain('Use a code from the app instead');
      });

      it('checks every 2 seconds and signs in once approved', async () => {
        const page = await pushPage(['push'], {
          'POST /login/mfa/push/start': ok({ number: 47 }),
          'GET /login/mfa/push/status': [ok({ status: 'pending' }), ok({ status: 'approved' })],
          'POST /login/mfa/verify': back(),
        });
        expect(page.api.sent('GET /login/mfa/push/status')).toHaveLength(0);
        await tick(page, 2_000);
        expect(page.api.sent('GET /login/mfa/push/status')[0]!.path).toBe('/login/mfa/push/status?tx=tx1');
        expect(page.assign).not.toHaveBeenCalled();
        await tick(page, 2_000);
        expect(page.api.sent('POST /login/mfa/verify')[0]!.body).toEqual({ tx: 'tx1', method: 'push', code: '' });
        expect(page.assign).toHaveBeenCalledWith(BACK);
        await tick(page, 10_000);
        expect(page.api.sent('GET /login/mfa/push/status')).toHaveLength(2);
      });

      it('warns when the request is denied, and can send another', async () => {
        const page = await pushPage(['push'], { 'POST /login/mfa/push/start': ok({ number: 47 }), 'GET /login/mfa/push/status': ok({ status: 'denied' }) });
        await tick(page, 2_000);
        expect(page.alert()).toBe("The sign-in was denied on your phone. If that wasn't you, someone may know your password: change it.");
        await tick(page, 10_000);
        expect(page.api.sent('GET /login/mfa/push/status')).toHaveLength(1);

        page.api.on('GET /login/mfa/push/status', ok({ status: 'pending' }));
        await page.click('Try again');
        expect(page.api.sent('POST /login/mfa/push/start')).toHaveLength(2);
        expect(page.text()).toContain('Waiting for your phone…');
      });

      it('says when the request timed out, and can send it again', async () => {
        const page = await pushPage(['push'], { 'POST /login/mfa/push/start': ok({ number: 47 }), 'GET /login/mfa/push/status': ok({ status: 'expired' }) });
        await tick(page, 2_000);
        expect(page.text()).toContain('The request timed out.');
        expect(page.button('Send it again')).toBeDefined();
      });

      it('keeps checking after a failed check, but stops when the sign-in expires', async () => {
        const page = await pushPage(['push'], {
          'POST /login/mfa/push/start': ok({ number: 47 }),
          'GET /login/mfa/push/status': [offline, fail(400, 'login_expired')],
        });
        await tick(page, 2_000);
        await tick(page, 2_000);
        expect(page.heading()).toBe('Sign-in expired');
        await tick(page, 10_000);
        expect(page.api.sent('GET /login/mfa/push/status')).toHaveLength(2);
      });

      it('stops checking after switching to a code', async () => {
        const page = await pushPage(['push', 'totp', 'recovery'], { 'POST /login/mfa/push/start': ok({ number: 47 }), 'GET /login/mfa/push/status': ok({ status: 'pending' }) });
        await page.click('Use a code from the app instead');
        expect(page.text()).toContain('Enter the 6-digit code from your authenticator app.');
        expect(page.text()).toContain('Approve on your phone instead');
        await tick(page, 10_000);
        expect(page.api.sent('GET /login/mfa/push/status')).toHaveLength(0);
      });

      it('can switch back to the phone from a code', async () => {
        const page = await pushPage(['push', 'totp'], { 'POST /login/mfa/push/start': ok({ number: 47 }), 'GET /login/mfa/push/status': ok({ status: 'pending' }) });
        await page.click('Use a code from the app instead');
        await page.click('Approve on your phone instead');
        await tick(page, 0);
        expect(page.api.sent('POST /login/mfa/push/start')).toHaveLength(2);
        expect(page.el.querySelector('.push-number')!.textContent).toBe('47');
      });

      it('offers to send the request again when it could not be sent', async () => {
        const page = await pushPage(['push'], { 'POST /login/mfa/push/start': offline });
        expect(page.alert()).toBe("Can't reach geeth.world. Check your connection and try again.");
        expect(page.button('Send request')).toBeDefined();
        await tick(page, 10_000);
        expect(page.api.sent('GET /login/mfa/push/status')).toHaveLength(0);
      });
    });
  });

  describe('adding a passkey after signing in', () => {
    const ENROLL_ROUTES = {
      'POST /login/password': ok({ enroll_token: 'e1' }),
      'POST /login/passkey/confirm/send': ok({ sent_to: 'a***@example.com' }),
      'POST /login/passkey/confirm/verify': ok(),
      'POST /login/passkey/register/options': ok(CREATION_OPTIONS),
      'POST /login/passkey/register': ok(),
      'POST /login/continue': back(),
    };

    async function enrollPage(routes: Parameters<typeof fakeApi>[0] = {}) {
      const webauthn = stubWebAuthn();
      const page = await render({ ...ENROLL_ROUTES, ...routes });
      await signIn(page);
      return { ...page, webauthn };
    }

    it('goes straight back to the app in a browser without passkeys', async () => {
      const page = await render(ENROLL_ROUTES);
      await signIn(page);
      await vi.waitFor(() => expect(page.assign).toHaveBeenCalledWith(BACK));
      await page.fixture.whenStable();
      expect(page.api.sent('POST /login/continue')).toEqual([expect.objectContaining({ body: { enroll_token: 'e1' } })]);
      expect(page.heading()).toBe('Signed in');
    });

    it('keeps the form busy until it is on its way back to the app', async () => {
      const reply = held(back());
      const page = await render({ ...ENROLL_ROUTES, 'POST /login/continue': reply.route });
      await signIn(page);
      await vi.waitFor(() => expect(page.api.sent('POST /login/continue')).toHaveLength(1));
      await page.fixture.whenStable();
      expect(page.button('Signing in…').disabled).toBe(true);
      reply.release();
      await vi.waitFor(() => expect(page.assign).toHaveBeenCalledWith(BACK));
      await page.fixture.whenStable();
    });

    it('shows an error on the form when it cannot get back to the app', async () => {
      const page = await render({ ...ENROLL_ROUTES, 'POST /login/continue': offline });
      await signIn(page);
      await vi.waitFor(() => expect(page.alert()).toBe("Can't reach geeth.world. Check your connection and try again."));
      await page.fixture.whenStable();
      expect(page.heading()).toBe('Sign in');
      expect(page.button('Sign in').disabled).toBe(false);
      expect(page.assign).not.toHaveBeenCalled();
    });

    it('offers a passkey, confirms by email, then adds it and goes back', async () => {
      const page = await enrollPage();
      page.webauthn.create.mockResolvedValue(attestationCredential(['internal'], 'platform'));
      expect(page.heading()).toBe('Sign in faster next time');

      await page.click('Add a passkey');
      expect(page.api.sent('POST /login/passkey/confirm/send')[0]!.body).toEqual({ enroll_token: 'e1' });
      expect(page.heading()).toBe("Confirm it's you");
      expect(page.text()).toContain('We emailed a 6-digit code to a***@example.com.');

      page.fill({ '#confirm-code': ' 123456 ' });
      await page.click('Confirm and add passkey');
      expect(page.api.sent('POST /login/passkey/confirm/verify')[0]!.body).toEqual({ enroll_token: 'e1', code: '123456' });
      const options = page.webauthn.create.mock.calls[0]![0]!.publicKey!;
      expect(bytes(options.challenge)).toEqual([4, 5, 6]);
      expect(bytes(options.user.id)).toEqual([7]);
      expect(page.api.sent('POST /login/passkey/register')[0]!.body).toEqual({
        enroll_token: 'e1',
        credential: {
          id: 'cred-1', rawId: '-_-_', type: 'public-key', authenticatorAttachment: 'platform',
          response: { clientDataJSON: 'AQID', attestationObject: 'CQk', transports: ['internal'] },
        },
      });
      expect(page.assign).toHaveBeenCalledWith(BACK);
    });

    it('wants the 6-digit code before asking the device', async () => {
      const page = await enrollPage();
      await page.click('Add a passkey');
      page.fill({ '#confirm-code': '12345' });
      await page.click('Confirm and add passkey');
      expect(page.alert()).toBe('Enter the 6-digit code from the email.');
      expect(page.webauthn.create).not.toHaveBeenCalled();
    });

    it('lets the person retry a cancelled device prompt without a new code', async () => {
      const page = await enrollPage();
      page.webauthn.create.mockRejectedValueOnce(cancelled()).mockResolvedValueOnce(attestationCredential());
      await page.click('Add a passkey');
      page.fill({ '#confirm-code': '123456' });
      await page.click('Confirm and add passkey');
      expect(page.alert()).toBe('Passkey not added. Try again or choose “Not now”.');
      expect(page.assign).not.toHaveBeenCalled();

      page.fill({ '#confirm-code': '' });
      await page.click('Confirm and add passkey');
      expect(page.api.sent('POST /login/passkey/confirm/verify')).toHaveLength(1);
      expect(page.assign).toHaveBeenCalledWith(BACK);
    });

    it('stays put when the device returns no passkey', async () => {
      const page = await enrollPage();
      await page.click('Add a passkey');
      page.fill({ '#confirm-code': '123456' });
      await page.click('Confirm and add passkey');
      expect(page.api.sent('POST /login/passkey/register')).toHaveLength(0);
      expect(page.heading()).toBe("Confirm it's you");
    });

    it('explains when the passkey is already saved', async () => {
      const page = await enrollPage({ 'POST /login/passkey/register': fail(400, 'passkey_exists') });
      page.webauthn.create.mockResolvedValue(attestationCredential());
      await page.click('Add a passkey');
      page.fill({ '#confirm-code': '123456' });
      await page.click('Confirm and add passkey');
      expect(page.alert()).toBe('This passkey is already saved.');
    });

    it('goes back to the app on "Not now", from either step', async () => {
      const first = await enrollPage();
      await first.click('Not now');
      expect(first.assign).toHaveBeenCalledWith(BACK);

      const second = await enrollPage();
      await second.click('Add a passkey');
      await second.click('Not now');
      expect(second.assign).toHaveBeenCalledWith(BACK);
    });

    it('shows an error when the confirmation email cannot be sent', async () => {
      const page = await enrollPage({ 'POST /login/passkey/confirm/send': offline });
      await page.click('Add a passkey');
      expect(page.alert()).toBe("Can't reach geeth.world. Check your connection and try again.");
      expect(page.heading()).toBe('Sign in faster next time');
    });

    describe('when the app requires a security key', () => {
      const KEY_ROUTES = { 'POST /login/password': ok({ enroll_token: 'e1', enroll_required: 'device_key' }) };

      it('asks for the key and goes back to the app once it is added', async () => {
        const page = await enrollPage(KEY_ROUTES);
        page.webauthn.create.mockResolvedValue(attestationCredential(['usb'], 'cross-platform'));
        expect(page.heading()).toBe('Set up your security key');
        expect(page.text()).toContain('needs a security key (such as a YubiKey) or a passkey that stays on this device');
        expect(page.text()).toContain('You will use it whenever it asks for one.');
        expect(page.text()).not.toContain('every time you sign in');
        expect(page.text()).not.toContain('Not now');
        await page.click('Add security key');
        expect(page.api.sent('POST /login/passkey/confirm/verify')).toHaveLength(0);
        expect(page.api.sent('POST /login/passkey/register')[0]!.body).toMatchObject({ enroll_token: 'e1', credential: { authenticatorAttachment: 'cross-platform' } });
        expect(page.assign).toHaveBeenCalledWith(BACK);
      });

      it('explains a cancelled key prompt', async () => {
        const page = await enrollPage(KEY_ROUTES);
        page.webauthn.create.mockRejectedValue(cancelled());
        await page.click('Add security key');
        expect(page.alert()).toBe('Security key not added. Try again.');
      });

      it('explains a synced passkey that the app does not accept', async () => {
        const page = await enrollPage({ ...KEY_ROUTES, 'POST /login/passkey/register': fail(400, 'device_key_required') });
        page.webauthn.create.mockResolvedValue(attestationCredential());
        await page.click('Add security key');
        expect(page.alert()).toBe('That passkey can sync to other devices. Use a security key, Windows Hello, or a passkey kept only on this device.');
      });

      it('says when this browser cannot create one', async () => {
        const page = await render({ ...ENROLL_ROUTES, ...KEY_ROUTES });
        await signIn(page);
        expect(page.heading()).toBe('Set up your security key');
        expect(page.alert()).toBe("This browser can't create one. Open this page in an up-to-date browser.");
        expect(page.button('Add security key').disabled).toBe(true);
      });
    });
  });

  describe('two-step set-up after signing in', () => {
    const SECRET = 'JBSWY3DPEHPK3PXP';
    const URI = `otpauth://totp/geeth.world:ada%40example.com?secret=${SECRET}&issuer=geeth.world`;
    const CODES = ['AAAA-BBBB-CCCC', 'DDDD-EEEE-FFFF'];
    const SETUP_ROUTES = {
      'POST /login/password': ok({ enroll_token: 'e1', mfa_setup: 'offered' }),
      'POST /login/setup/totp': ok({ secret: SECRET, otpauth_uri: URI }),
      'POST /login/setup/totp/confirm': ok({ recovery_codes: CODES }),
      'POST /login/passkey/confirm/send': ok({ sent_to: 'a***@example.com' }),
      'POST /login/passkey/confirm/verify': ok(),
      'POST /login/passkey/register/options': ok(CREATION_OPTIONS),
      'POST /login/passkey/register': ok(),
      'POST /login/continue': back(),
    };

    async function setupPage(routes: Parameters<typeof fakeApi>[0] = {}, { passkeys = true } = {}) {
      const webauthn = passkeys ? stubWebAuthn() : null;
      const page = await render({ ...SETUP_ROUTES, ...routes });
      await signIn(page);
      return { ...page, webauthn };
    }

    function stubClipboard() {
      const writeText = vi.fn(async (_text: string) => undefined);
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
      onTestFinished(() => {
        delete (navigator as { clipboard?: unknown }).clipboard;
      });
      return writeText;
    }

    describe('offered, when nothing is set up', () => {
      it('says two-step verification is not set up and offers an authenticator app or a passkey, or Later', async () => {
        const page = await setupPage();
        expect(page.heading()).toBe('Protect your account');
        expect(page.text()).toContain('Two-step verification is not set up. Anyone who learns your password can sign in as you.');
        expect(page.button('Set up an authenticator app')).toBeDefined();
        expect(page.button('Add a passkey')).toBeDefined();
        expect(page.text()).toContain("We'll remind you on this device in 7 days.");
        expect(page.api.sent('POST /login/continue')).toHaveLength(0);
      });

      it('goes straight to the app on "Later", and says so, so it is remembered', async () => {
        const page = await setupPage();
        await page.click('Later');
        expect(page.api.sent('POST /login/continue')[0]!.body).toEqual({ enroll_token: 'e1', later: true });
        expect(page.assign).toHaveBeenCalledWith(BACK);
      });

      it('still offers the authenticator app in a browser without passkeys', async () => {
        const page = await setupPage({}, { passkeys: false });
        expect(page.heading()).toBe('Protect your account');
        expect(page.text()).not.toContain('Add a passkey');
        expect(page.assign).not.toHaveBeenCalled();
      });

      it('sets up an authenticator app: QR code and setup key, the first code, recovery codes, then the app', async () => {
        const page = await setupPage();
        const writeText = stubClipboard();
        await page.click('Set up an authenticator app');
        expect(page.api.sent('POST /login/setup/totp')[0]!.body).toEqual({ enroll_token: 'e1' });
        expect(page.heading()).toBe('Set up your authenticator app');
        expect(page.el.querySelector('svg.qr[aria-label="QR code for your authenticator app"]')).not.toBeNull();
        expect(page.el.querySelector('code.key')!.textContent).toBe('JBSW Y3DP EHPK 3PXP');
        expect(page.el.querySelector<HTMLAnchorElement>('a[href^="otpauth:"]')!.getAttribute('href')).toBe(URI);

        page.fill({ '#setup-code': ' 123456 ' });
        await page.click('Turn on');
        expect(page.api.sent('POST /login/setup/totp/confirm')[0]!.body).toEqual({ enroll_token: 'e1', code: '123456' });
        expect(page.heading()).toBe('Two-step verification is on');
        expect(page.el.querySelector('pre.codes')!.textContent).toBe(CODES.join('\n'));
        expect(page.api.sent('POST /login/continue')).toHaveLength(0);

        await page.click('Copy codes');
        expect(writeText).toHaveBeenCalledWith(CODES.join('\n'));
        expect(page.button('Copied')).toBeDefined();

        await page.click("I've saved them. Continue to Art Studio");
        expect(page.api.sent('POST /login/continue')[0]!.body).toEqual({ enroll_token: 'e1' });
        expect(page.assign).toHaveBeenCalledWith(BACK);
      });

      it('wants the 6-digit code from the app before calling the server', async () => {
        const page = await setupPage();
        await page.click('Set up an authenticator app');
        page.fill({ '#setup-code': '12 34' });
        await page.click('Turn on');
        expect(page.alert()).toBe('Enter the 6-digit code from the app.');
        expect(page.api.sent('POST /login/setup/totp/confirm')).toHaveLength(0);
      });

      it("explains a wrong code (usually the phone's clock) and clears the field", async () => {
        const page = await setupPage({ 'POST /login/setup/totp/confirm': [fail(400, 'invalid_code'), ok({ recovery_codes: CODES })] });
        await page.click('Set up an authenticator app');
        page.fill({ '#setup-code': '000000' });
        await page.click('Turn on');
        expect(page.alert()).toBe('That code is wrong. Check the time on your phone and try again.');
        expect(page.input('#setup-code').value).toBe('');
        expect(document.activeElement).toBe(page.input('#setup-code'));
        page.fill({ '#setup-code': '123456' });
        await page.click('Turn on');
        expect(page.heading()).toBe('Two-step verification is on');
      });

      it('goes back to the choice when the setup timed out, or on "Back"', async () => {
        const page = await setupPage({ 'POST /login/setup/totp/confirm': fail(400, 'setup_expired') });
        await page.click('Set up an authenticator app');
        await page.click('Back');
        expect(page.heading()).toBe('Protect your account');
        await page.click('Set up an authenticator app');
        page.fill({ '#setup-code': '123456' });
        await page.click('Turn on');
        expect(page.heading()).toBe('Protect your account');
        expect(page.alert()).toBe('Setup timed out. Start again.');
      });

      it('shows an error on the choice when the setup cannot start', async () => {
        const page = await setupPage({ 'POST /login/setup/totp': offline });
        await page.click('Set up an authenticator app');
        expect(page.heading()).toBe('Protect your account');
        expect(page.alert()).toBe("Can't reach geeth.world. Check your connection and try again.");
      });

      it('adds a passkey after an emailed code, so it counts as two factors; "Back" returns to the choice', async () => {
        const page = await setupPage();
        page.webauthn!.create.mockResolvedValue(attestationCredential(['internal'], 'platform'));
        await page.click('Add a passkey');
        expect(page.heading()).toBe("Confirm it's you");
        expect(page.text()).not.toContain('Not now');
        await page.click('Back');
        expect(page.heading()).toBe('Protect your account');

        await page.click('Add a passkey');
        page.fill({ '#confirm-code': '123456' });
        await page.click('Confirm and add passkey');
        expect(page.api.sent('POST /login/passkey/confirm/verify')[0]!.body).toEqual({ enroll_token: 'e1', code: '123456' });
        expect(page.api.sent('POST /login/passkey/register')).toHaveLength(1);
        expect(page.assign).toHaveBeenCalledWith(BACK);
      });
    });

    describe('required by the app', () => {
      const REQUIRED = { 'POST /login/password': ok({ enroll_token: 'e1', mfa_setup: 'required' }) };

      it('asks for set-up with no way to skip it', async () => {
        const page = await setupPage(REQUIRED);
        expect(page.heading()).toBe('Set up two-step verification');
        expect(page.text()).toContain("Art Studio needs it before you continue. From now on, you'll confirm it's you with an authenticator app or a passkey.");
        expect(page.text()).not.toContain('Later');
        expect(page.text()).not.toContain('remind you');
      });

      it('adds a passkey straight away: the emailed code already proved it is you', async () => {
        const page = await setupPage(REQUIRED);
        page.webauthn!.create.mockResolvedValue(attestationCredential(['internal'], 'platform'));
        await page.click('Add a passkey');
        expect(page.api.sent('POST /login/passkey/confirm/send')).toHaveLength(0);
        expect(page.api.sent('POST /login/passkey/register')[0]!.body).toMatchObject({ enroll_token: 'e1' });
        expect(page.assign).toHaveBeenCalledWith(BACK);
      });

      it('explains a cancelled passkey prompt and stays on the choice', async () => {
        const page = await setupPage(REQUIRED);
        page.webauthn!.create.mockRejectedValue(cancelled());
        await page.click('Add a passkey');
        expect(page.alert()).toBe('Passkey not added. Try again, or set up an authenticator app.');
        expect(page.heading()).toBe('Set up two-step verification');
        expect(page.assign).not.toHaveBeenCalled();
      });

      it('sets up an authenticator app the same way, then continues', async () => {
        const page = await setupPage(REQUIRED);
        await page.click('Set up an authenticator app');
        page.fill({ '#setup-code': '123456' });
        await page.click('Turn on');
        await page.click("I've saved them. Continue to Art Studio");
        expect(page.assign).toHaveBeenCalledWith(BACK);
      });

      it('explains when the server says set-up is not finished', async () => {
        const page = await setupPage({ ...REQUIRED, 'POST /login/setup/totp/confirm': ok({ recovery_codes: CODES }), 'POST /login/continue': fail(403, 'mfa_setup_required') });
        await page.click('Set up an authenticator app');
        page.fill({ '#setup-code': '123456' });
        await page.click('Turn on');
        await page.click("I've saved them. Continue to Art Studio");
        expect(page.alert()).toBe('Set up an authenticator app or a passkey to continue.');
      });
    });
  });

  describe('identity providers', () => {
    const PROVIDERS = [{ id: 'google', name: 'Google', type: 'google' }, { id: 'acme', name: 'Acme SSO', type: 'oidc' }];
    const withProviders = () => ok({ ...TX, providers: PROVIDERS });
    const START = (provider: string, hint?: string) =>
      `http://localhost:7001/login/federated/start?tx=tx1&provider=${provider}${hint ? `&login_hint=${encodeURIComponent(hint)}` : ''}`;

    it('offers "Continue with …" for each provider, above the email form, with Google\'s own logo', async () => {
      const page = await render({ 'GET /login/transaction': withProviders() });
      const labels = [...page.el.querySelectorAll('.sign-in-options button')].map((b) => b.textContent!.trim());
      expect(labels).toEqual(['Continue with Google', 'Continue with Acme SSO']);
      const buttons = page.el.querySelectorAll('.sign-in-options button');
      expect(buttons[0]!.querySelector('app-brand-logo path')?.getAttribute('fill')).toBe('#EA4335');
      expect(buttons[0]!.querySelector('app-icon')).toBeNull();
      expect(buttons[1]!.querySelector('app-icon')).not.toBeNull();
      expect(buttons[1]!.querySelector('app-brand-logo')).toBeNull();
      expect(page.el.querySelector('.divider')!.textContent!.trim()).toBe('or use your email');
    });

    it('shows no provider buttons when the tenant has none', async () => {
      const page = await render();
      expect(page.el.querySelector('.sign-in-options')).toBeNull();
      expect(page.text()).not.toContain('Continue with');
    });

    it('goes to the provider through the auth server', async () => {
      const page = await render({ 'GET /login/transaction': withProviders() });
      await page.click('Continue with Acme SSO');
      expect(page.assign).toHaveBeenCalledWith(START('acme'));
      expect(page.el.querySelector('[role="status"]')!.textContent!.trim()).toBe('Taking you to Acme SSO…');
    });

    it('finishes the sign-in when the provider sends the person back, and cleans the address bar', async () => {
      const page = await render({ 'GET /login/transaction': withProviders(), 'POST /login/federated/complete': back() }, '?tx=tx1&federated=1');
      await vi.waitFor(() => expect(page.assign).toHaveBeenCalledWith(BACK));
      expect(page.api.sent('POST /login/federated/complete')[0]!.body).toEqual({ tx: 'tx1' });
      expect(location.search).toBe('?tx=tx1');
      expect(page.heading()).toBe('Signed in');
    });

    it('asks for the second step when the app needs one', async () => {
      const page = await render({
        'GET /login/transaction': withProviders(), 'POST /login/federated/complete': ok({ mfa_required: true, methods: ['totp'] }),
      }, '?tx=tx1&federated=1');
      await vi.waitFor(() => expect(page.heading()).toBe('Two-step verification'));
      expect(page.assign).not.toHaveBeenCalled();
    });

    it('shows the sign-in form with the reason when finishing fails', async () => {
      const page = await render({
        'GET /login/transaction': withProviders(), 'POST /login/federated/complete': fail(401, 'invalid_credentials'),
      }, '?tx=tx1&federated=1');
      await vi.waitFor(() => expect(page.heading()).toBe('Sign in'));
      expect(page.alert()).toBe('Email or password is incorrect.');
    });

    it('explains what went wrong at the provider', async () => {
      for (const [code, message] of [
        ['no_account', "There's no account for that email address yet. Ask the app's administrator for access, or sign in another way."],
        ['cancelled', 'Sign-in was cancelled. Choose how you want to sign in.'],
        ['email_not_verified', "Your account at that provider has no verified email address, so it can't be used here. Verify it there, or sign in another way."],
        ['something_new', 'Something went wrong. Try again.'],
      ]) {
        const page = await render({ 'GET /login/transaction': withProviders() }, `?tx=tx1&federated_error=${code}`);
        expect(page.heading(), code).toBe('Sign in');
        expect(page.alert(), code).toBe(message);
        expect(location.search, code).toBe('?tx=tx1');
        page.fixture.destroy();
      }
    });

    it('says the sign-in expired, with or without a transaction', async () => {
      expect((await render({}, '?tx=tx1&federated_error=login_expired')).heading()).toBe('Sign-in expired');
      expect((await render({}, '?federated_error=login_expired')).heading()).toBe('Sign-in expired');
      const lost = await render({}, '?federated_error=provider_error');
      expect(lost.heading()).toBe('Nothing to sign in to');
      expect(lost.alert()).toBe("We couldn't sign you in with that provider. Try again, or sign in another way.");
      expect(lost.api.requests).toEqual([]);
    });

    describe('home-realm discovery', () => {
      async function typeEmail(page: Page, email: string) {
        const input = page.input('#email');
        input.value = email;
        input.dispatchEvent(new Event('input'));
        await tick(page, 400);
      }

      it('sends people whose domain has a provider there, with their email as a hint', async () => {
        fakeTimeouts();
        const page = await render({
          'GET /login/transaction': withProviders(),
          'POST /login/federated/discover': ok({ provider: { id: 'acme', name: 'Acme SSO', type: 'oidc' } }),
        });
        await typeEmail(page, 'ada@acme.com');
        expect(page.api.sent('POST /login/federated/discover')[0]!.body).toEqual({ tx: 'tx1', email: 'ada@acme.com' });
        expect(page.text()).toContain('Your organization signs you in with Acme SSO.');
        expect(page.input('#password').hidden).toBe(true);
        page.el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
        await page.fixture.whenStable();
        expect(page.el.querySelector('button[type=submit]')).toBeNull();
        expect(page.assign).toHaveBeenCalledWith(START('acme', 'ada@acme.com'));
        expect(page.api.sent('POST /login/password')).toEqual([]);
        vi.useRealTimers();
      });

      it('waits for a complete address and a pause before asking', async () => {
        fakeTimeouts();
        const page = await render({ 'GET /login/transaction': withProviders(), 'POST /login/federated/discover': ok({ provider: null }) });
        await typeEmail(page, 'ada@acme');
        const input = page.input('#email');
        input.value = 'ada@acme.c';
        input.dispatchEvent(new Event('input'));
        await tick(page, 100);
        expect(page.api.sent('POST /login/federated/discover')).toEqual([]);
        await typeEmail(page, 'ada@acme.com');
        expect(page.api.sent('POST /login/federated/discover').length).toBe(1);
        expect(page.input('#password').hidden).toBe(false);
        vi.useRealTimers();
      });

      it('lets the person use a password instead, and stops asking for that domain', async () => {
        fakeTimeouts();
        const page = await render({
          'GET /login/transaction': withProviders(),
          'POST /login/federated/discover': ok({ provider: { id: 'acme', name: 'Acme SSO', type: 'oidc' } }),
          'POST /login/password': back(),
        });
        await typeEmail(page, 'ada@acme.com');
        await page.click('Use a password instead');
        expect(page.input('#password').hidden).toBe(false);
        await typeEmail(page, 'bob@acme.com');
        expect(page.api.sent('POST /login/federated/discover').length).toBe(1);
        vi.useRealTimers();
        await signIn(page, 'bob@acme.com');
        expect(page.assign).toHaveBeenCalledWith(BACK);
      });

      it('checks the domain when Enter is pressed before the pause, without a password', async () => {
        const page = await render({
          'GET /login/transaction': withProviders(),
          'POST /login/federated/discover': ok({ provider: { id: 'acme', name: 'Acme SSO', type: 'oidc' } }),
        });
        page.fill({ '#email': 'ada@acme.com' });
        await page.click('Sign in');
        await vi.waitFor(() => expect(page.assign).toHaveBeenCalledWith(START('acme', 'ada@acme.com')));
      });

      it('never asks when the tenant has no providers', async () => {
        fakeTimeouts();
        const page = await render();
        await typeEmail(page, 'ada@acme.com');
        expect(page.api.sent('POST /login/federated/discover')).toEqual([]);
        vi.useRealTimers();
      });

      it('keeps the password form working when discovery fails', async () => {
        fakeTimeouts();
        const page = await render({ 'GET /login/transaction': withProviders(), 'POST /login/federated/discover': fail(500, 'server_error'), 'POST /login/password': back() });
        await typeEmail(page, 'ada@acme.com');
        expect(page.alert()).toBeNull();
        vi.useRealTimers();
        await signIn(page);
        expect(page.assign).toHaveBeenCalledWith(BACK);
      });
    });
  });

});
