import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { AccountPage } from './account';
import { App, browser } from './app';
import { InvitePage, inviteBrowser } from './invite';
import { parsePolicy } from './login-api';
import { fail, fakeApi, ok } from '../testing/fake-api';

/**
 * The pages follow the project's sign-in policy (GET /login/policy and friends): which ways to sign
 * in they show, the password rules under every new-password field, and the expired-password step.
 */

const TX = { client_name: 'Art Studio', signup_enabled: true };
const BACK = 'https://art.example/callback?code=c1';
const HINTS = ['At least 14 characters.', 'Include a number.', 'Not your email address.', 'Not a password known from a data breach.'];

const policy = (patch: Record<string, unknown> = {}) => ({
  strategy: 'password',
  methods: { password: true, passkey: true, email_code: false },
  signup: { open: true, allowed_domains: [] },
  password_reset: true,
  password_rules: { min_length: 14, max_length: 128, require_uppercase: false, require_lowercase: false, require_number: true, require_symbol: false, hints: HINTS },
  two_step: { mode: 'prompt', setup_methods: ['totp', 'passkey'] },
  ...patch,
});
/** The live checklist under a new-password field (see password-meter-pages.spec.ts for it at work). */
const LINES = ['At least 14 characters', 'A number', 'Not your email address'];
const meterLines = (el: HTMLElement, wrapper: string) =>
  [...el.querySelectorAll(`${wrapper} app-password-meter li`)].map((li) => li.textContent!.replace(/^\s*Still needed:\s*/, '').trim()).slice(0, 3);
const PASSWORDLESS = policy({ strategy: 'passwordless', methods: { password: false, passkey: true, email_code: true }, password_reset: false });

const settle = async (fixture: { whenStable: () => Promise<unknown> }) => {
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
};

async function signInPage(routes: Parameters<typeof fakeApi>[0] = {}) {
  vi.spyOn(browser, 'assign').mockImplementation(() => undefined);
  const api = fakeApi({ 'GET /login/transaction': ok(TX), 'GET /login/policy': ok(policy()), ...routes });
  history.replaceState(null, '', '/?tx=tx1');
  const fixture = TestBed.createComponent(App);
  await settle(fixture);
  const el = fixture.nativeElement as HTMLElement;
  const buttons = () => [...el.querySelectorAll('button')].map((b) => b.textContent!.trim());
  const click = async (label: string) => {
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === label)!.click();
    await settle(fixture);
  };
  const fill = (values: Record<string, string>) => {
    for (const [selector, value] of Object.entries(values)) el.querySelector<HTMLInputElement>(selector)!.value = value;
  };
  const visible = (selector: string) => {
    const node = el.querySelector<HTMLElement>(selector);
    return !!node && !node.hidden;
  };
  return { fixture, el, api, buttons, click, fill, visible, text: () => el.textContent!.replace(/\s+/g, ' '), heading: () => el.querySelector('h1')?.textContent?.trim() };
}

describe('parsePolicy', () => {
  it('reads the server\'s policy, and keeps today\'s behaviour for anything missing', () => {
    expect(parsePolicy(policy())).toEqual({
      strategy: 'password', methods: { password: true, passkey: true, emailCode: false }, signupOpen: true, allowedDomains: [], passwordReset: true, resetCodeMinutes: 10,
      passwordRules: { minLength: 14, maxLength: 128, requireUppercase: false, requireLowercase: false, requireNumber: true, requireSymbol: false, blockPersonalInfo: true, blockProjectName: false, projectName: null, breachCheck: true, historyCount: 0, expiryDays: null, hints: HINTS }, twoStep: { mode: 'prompt', setupMethods: ['totp', 'passkey'] },
    });
    expect(parsePolicy({})).toEqual({
      strategy: 'password', methods: { password: true, passkey: true, emailCode: false }, signupOpen: false, allowedDomains: [], passwordReset: true, resetCodeMinutes: 10,
      passwordRules: { minLength: 10, maxLength: 1024, requireUppercase: false, requireLowercase: false, requireNumber: false, requireSymbol: false, blockPersonalInfo: true, blockProjectName: false, projectName: null, breachCheck: true, historyCount: 0, expiryDays: null, hints: [] }, twoStep: { mode: 'prompt', setupMethods: ['totp', 'passkey'] },
    });
  });
});

describe('the sign-in page under a project policy', () => {
  it('asks for the policy with the sign-in', async () => {
    const page = await signInPage();
    expect(page.api.sent('GET /login/policy')[0]!.path).toBe('/login/policy?tx=tx1');
  });

  it('works as before when the server does not say', async () => {
    const page = await signInPage({ 'GET /login/policy': fail(404, 'not_found') });
    expect(page.visible('#password')).toBe(true);
    expect(page.buttons()).toContain('Forgot password?');
  });

  it('hides "Forgot password?" when the project has no password reset', async () => {
    const page = await signInPage({ 'GET /login/policy': ok(policy({ password_reset: false })) });
    expect(page.buttons()).not.toContain('Forgot password?');
    expect(page.visible('#password')).toBe(true);
  });

  it('offers an emailed code next to the password when the project allows it', async () => {
    const page = await signInPage({
      'GET /login/policy': ok(policy({ methods: { password: true, passkey: true, email_code: true } })),
      'POST /login/email-code/request': ok({ ok: true }),
    });
    page.fill({ '#email': 'ada@example.com' });
    await page.click('Email me a sign-in code instead');
    expect(page.api.sent('POST /login/email-code/request')[0]!.body).toEqual({ tx: 'tx1', email: 'ada@example.com' });
    expect(page.heading()).toBe('Check your email');
  });

  it('passwordless: no password field, and the email gets a sign-in code that signs in', async () => {
    const page = await signInPage({
      'GET /login/policy': ok(PASSWORDLESS),
      'POST /login/email-code/request': ok({ ok: true }),
      'POST /login/email-code/verify': ok({ redirect_to: BACK }),
    });
    expect(page.visible('#password')).toBe(false);
    expect(page.buttons()).not.toContain('Forgot password?');
    page.fill({ '#email': 'ada@example.com' });
    await page.click('Email me a sign-in code');
    expect(page.api.sent('POST /login/password')).toHaveLength(0);
    page.fill({ '#sign-in-code': '123456' });
    page.el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle(page.fixture);
    expect(page.api.sent('POST /login/email-code/verify')[0]!.body).toEqual({ tx: 'tx1', email: 'ada@example.com', code: '123456' });
    expect(browser.assign).toHaveBeenCalledWith(BACK);
  });

  it('passwordless sign-up asks for no password', async () => {
    const page = await signInPage({
      'GET /login/policy': ok(PASSWORDLESS), 'POST /login/signup/request': ok(), 'POST /login/signup/complete': ok({ redirect_to: BACK }),
    });
    await page.click('New here? Create an account');
    page.fill({ '#signup-email': 'new@example.com' });
    await page.click('Send code');
    expect(page.visible('#signup-password')).toBe(false);
    expect(page.text()).toContain('No password needed');
    page.fill({ '#signup-code': '123456' });
    await page.click('Create account');
    expect(page.api.sent('POST /login/signup/complete')[0]!.body).toEqual({ tx: 'tx1', email: 'new@example.com', code: '123456', name: '' });
  });

  it('lists the project\'s password rules under the new password', async () => {
    const page = await signInPage({ 'POST /login/signup/request': ok() });
    await page.click('New here? Create an account');
    page.fill({ '#signup-email': 'new@example.com' });
    await page.click('Send code');
    expect(meterLines(page.el, '#signup-password-rules')).toEqual(LINES);
    expect(page.el.querySelector('#signup-password')!.getAttribute('minlength')).toBe('14');
  });

  it('shows the server\'s plain-English reason a password was refused', async () => {
    const page = await signInPage({
      'POST /login/signup/request': ok(),
      'POST /login/signup/complete': fail(400, 'weak_password', { reason: 'needs_number', error_description: 'Include at least one number.' }),
    });
    await page.click('New here? Create an account');
    page.fill({ '#signup-email': 'new@example.com' });
    await page.click('Send code');
    page.fill({ '#signup-code': '123456', '#signup-password': 'only letters here' });
    await page.click('Create account');
    expect(page.el.querySelector('[role="alert"]')!.textContent!.trim()).toBe('Include at least one number.');
  });

  it('an expired password: asks for a new one, then carries on to the app', async () => {
    const page = await signInPage({
      'GET /login/policy': ok(policy({ password_rules: { min_length: 10, max_length: 128, hints: ['At least 10 characters.', "You'll be asked to change it every 90 days."] } })),
      'POST /login/password': ok({ password_expired: true }),
      'POST /login/password/change': [fail(400, 'weak_password', { reason: 'reused', error_description: 'Choose a password you haven’t used recently.' }), ok({ redirect_to: BACK })],
    });
    page.fill({ '#email': 'ada@example.com', '#password': 'old password here' });
    await page.click('Sign in');
    expect(page.heading()).toBe('Choose a new password');
    expect(page.text()).toContain('asks for a new one every 90 days');
    page.fill({ '#expired-password': 'old password here' });
    await page.click('Save and continue');
    expect(page.el.querySelector('[role="alert"]')!.textContent!.trim()).toBe('Choose a password you haven’t used recently.');
    page.fill({ '#expired-password': 'a brand new passphrase' });
    await page.click('Save and continue');
    expect(page.api.sent('POST /login/password/change').at(-1)!.body).toEqual({ tx: 'tx1', password: 'a brand new passphrase' });
    expect(browser.assign).toHaveBeenCalledWith(BACK);
  });

  it('offers only the second steps the project allows', async () => {
    const page = await signInPage({
      'GET /login/policy': ok(policy({ two_step: { mode: 'prompt', setup_methods: ['passkey'] } })),
      'POST /login/password': ok({ enroll_token: 'e1', mfa_setup: 'offered' }),
    });
    page.fill({ '#email': 'ada@example.com', '#password': 'correct horse battery' });
    await page.click('Sign in');
    expect(page.buttons()).not.toContain('Set up an authenticator app');
  });

  it('explains the policy\'s refusals in plain English', async () => {
    const page = await signInPage({ 'POST /login/password': fail(403, 'network_not_allowed') });
    page.fill({ '#email': 'ada@example.com', '#password': 'correct horse battery' });
    await page.click('Sign in');
    expect(page.el.querySelector('[role="alert"]')!.textContent!.trim()).toBe(
      "This app can only be used from its organization's network. Connect to it (or its VPN), then try again.");
  });
});

describe('the invitation page under a project policy', () => {
  const TOKEN = 'sso_iv_4Qm3x8ZtYb2Lk9WcPd7Rn1Hs6Jf0Gv5Ue3Ta8Oy2Ix_1a2B3c';
  const INVITATION = { email: 'ada@example.com', name: 'Ada', tenant_name: 'Acme', tenant_slug: 'acme', expires_at: '2026-12-17T10:00:00Z' };

  async function invitePage(policyReply: ReturnType<typeof ok>) {
    vi.spyOn(inviteBrowser, 'assign').mockImplementation(() => undefined);
    const api = fakeApi({
      'POST /login/invitation/lookup': ok(INVITATION), 'POST /login/invitation/policy': policyReply,
      'POST /login/invitation/accept': ok({ redirect_to: 'http://localhost:7000/account?tenant=acme&welcome=1' }),
    });
    history.replaceState(null, '', `/invite#${TOKEN}`);
    const fixture = TestBed.createComponent(InvitePage);
    await settle(fixture);
    return { fixture, el: fixture.nativeElement as HTMLElement, api };
  }

  it('lists the rules and checks the minimum length first', async () => {
    const { fixture, el, api } = await invitePage(ok(policy()));
    expect(meterLines(el, '#invite-password-rules')).toEqual(LINES);
    el.querySelector<HTMLInputElement>('#invite-password')!.value = 'twelve chars';
    el.querySelector<HTMLInputElement>('#invite-confirm')!.value = 'twelve chars';
    el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle(fixture);
    expect(el.querySelector('[role="alert"]')!.textContent!.trim()).toBe('Use at least 14 characters.');
    expect(api.sent('POST /login/invitation/accept')).toHaveLength(0);
  });

  it('passwordless: activates the account without a password', async () => {
    const { fixture, el, api } = await invitePage(ok(PASSWORDLESS));
    expect((el.querySelector<HTMLInputElement>('#invite-password')!).hidden).toBe(true);
    expect(el.textContent).toContain('No password needed');
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Activate my account')!.click();
    await settle(fixture);
    expect(api.sent('POST /login/invitation/accept')[0]!.body).toEqual({ token: TOKEN });
  });
});

describe('the account page under a project policy', () => {
  const OVERVIEW = {
    user: { email: 'ada@example.com', name: 'Ada', email_verified: true }, mfa: { totp: false, recovery_codes_left: 0 },
    authenticators: [], sessions: [], passkeys: [],
  };
  const accountPolicy = (password: Record<string, unknown>, patch: Record<string, unknown> = {}) =>
    ok({ ...policy(patch), password: { set: true, changed_at: '2026-11-01T10:00:00Z', expires_at: null, ...password } });

  async function accountPage(routes: Parameters<typeof fakeApi>[0]) {
    const api = fakeApi({
      'GET /account/overview': ok(OVERVIEW), 'GET /account/identity': ok({ status: 'none' }), 'GET /account/apps': ok({ apps: [] }), ...routes,
    });
    history.replaceState(null, '', '/account?tenant=acme');
    const fixture = TestBed.createComponent(AccountPage);
    await settle(fixture);
    return { fixture, el: fixture.nativeElement as HTMLElement, api };
  }

  it('changes the password with the current one, under the project\'s rules', async () => {
    const { fixture, el, api } = await accountPage({ 'GET /account/policy': accountPolicy({}), 'POST /account/password': ok({ ok: true }) });
    expect(meterLines(el, '#next-password-rules')).toEqual(LINES);
    el.querySelector<HTMLInputElement>('#current-password')!.value = 'old password';
    el.querySelector<HTMLInputElement>('#next-password')!.value = 'a new passphrase 2';
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Change password')!.click();
    await settle(fixture);
    expect(api.sent('POST /account/password')[0]!.body).toEqual({ tenant: 'acme', current_password: 'old password', new_password: 'a new passphrase 2' });
    expect(el.textContent).toContain('Password changed. Your other devices were signed out.');
  });

  it('shows the server\'s reason when the new password breaks a rule', async () => {
    const { fixture, el } = await accountPage({
      'GET /account/policy': accountPolicy({}),
      'POST /account/password': fail(400, 'weak_password', { reason: 'too_short', error_description: 'Use at least 14 characters.' }),
    });
    el.querySelector<HTMLInputElement>('#current-password')!.value = 'old password';
    el.querySelector<HTMLInputElement>('#next-password')!.value = 'short';
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Change password')!.click();
    await settle(fixture);
    expect(el.textContent).toContain('Use at least 14 characters.');
  });

  it('has no password section in a passwordless project', async () => {
    const { el } = await accountPage({ 'GET /account/policy': accountPolicy({ set: false }, { methods: { password: false, passkey: true, email_code: true } }) });
    expect(el.querySelector('#next-password')).toBeNull();
  });
});
