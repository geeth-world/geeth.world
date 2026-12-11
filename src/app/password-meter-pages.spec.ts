import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountPage } from './account';
import { App, browser } from './app';
import { InvitePage, inviteBrowser } from './invite';
import { fakeApi, ok } from '../testing/fake-api';

/**
 * The live password checklist on every page where a password is chosen: sign-up, the reset, the
 * expired-password change, the invitation and the account page. Each asks the server about the
 * breach (POST /login/password-check) with what that page already has: the sign-in, the invitation
 * or the account's project.
 */

const TX = { client_name: 'Art Studio', signup_enabled: true };
const RULES = {
  min_length: 12, max_length: 128, require_uppercase: false, require_lowercase: false, require_number: true, require_symbol: false,
  block_personal_info: true, block_project_name: true, project_name: 'Acme', breach_check: true, history_count: 0, expiry_days: null, hints: [],
};
const policy = () => ({
  strategy: 'password', methods: { password: true, passkey: true, email_code: false }, signup: { open: true, allowed_domains: [] },
  password_reset: true, password_reset_minutes: 15, password_rules: RULES, two_step: { mode: 'prompt', setup_methods: ['totp', 'passkey'] },
});

const settle = async (fixture: { whenStable: () => Promise<unknown> }) => {
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
};

const STATES = ['met', 'unmet', 'checking', 'waiting', 'unknown'];
const lines = (el: HTMLElement, wrapper: string) =>
  [...el.querySelectorAll(`${wrapper} app-password-meter li`)].map((li) => ({ text: li.textContent!.replace(/\s+/g, ' ').trim(), state: STATES.find((st) => li.classList.contains(st)) }));

/** Types into a field and waits out the meter's quiet time, so the server is asked. */
async function type(fixture: { whenStable: () => Promise<unknown> }, input: HTMLInputElement, value: string) {
  input.value = value;
  input.dispatchEvent(new Event('input'));
  await vi.advanceTimersByTimeAsync(1100);
  await fixture.whenStable();
}

afterEach(() => vi.useRealTimers());

describe('the live password checklist on the sign-in pages', () => {
  async function signInPage(routes: Parameters<typeof fakeApi>[0]) {
    vi.spyOn(browser, 'assign').mockImplementation(() => undefined);
    const api = fakeApi({ 'GET /login/transaction': ok(TX), 'GET /login/policy': ok(policy()), ...routes });
    history.replaceState(null, '', '/?tx=tx1');
    const fixture = TestBed.createComponent(App);
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    const click = async (label: string) => {
      [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === label)!.click();
      await settle(fixture);
    };
    return { fixture, el, api, click };
  }

  it('sign-up: ticks the rules as they type and asks about breaches with the sign-in', async () => {
    const page = await signInPage({
      'POST /login/signup/request': ok(), 'POST /login/password-check': ok({ failed: [], breached: false }),
    });
    await page.click('New here? Create an account');
    page.el.querySelector<HTMLInputElement>('#signup-email')!.value = 'adalovelace@example.com';
    await page.click('Send code');
    const field = page.el.querySelector<HTMLInputElement>('#signup-password')!;
    expect(field.getAttribute('aria-describedby')).toBe('signup-password-rules');
    expect(lines(page.el, '#signup-password-rules').map((l) => l.text)).toEqual([
      'Still needed: At least 12 characters', 'Still needed: A number', 'Still needed: Not your email name ("adalovelace")',
      'Still needed: Not the name "Acme"', 'Not checked yet: Not found in a known data breach',
    ]);
    vi.useFakeTimers();
    await type(page.fixture, field, 'river stone 42 lamp');
    expect(page.api.sent('POST /login/password-check')[0]!.body).toEqual({ password: 'river stone 42 lamp', tx: 'tx1', email: 'adalovelace@example.com' });
    expect(lines(page.el, '#signup-password-rules').every((l) => l.state === 'met')).toBe(true);
    expect(page.el.querySelector('#signup-password-rules .strength-label')!.textContent).toContain('Good');
  });

  it('a breached password shows a cross and a reason, but the button still works', async () => {
    const page = await signInPage({
      'POST /login/signup/request': ok(), 'POST /login/password-check': ok({ failed: [], breached: true }),
    });
    await page.click('New here? Create an account');
    page.el.querySelector<HTMLInputElement>('#signup-email')!.value = 'new@example.com';
    await page.click('Send code');
    vi.useFakeTimers();
    await type(page.fixture, page.el.querySelector<HTMLInputElement>('#signup-password')!, 'password1234');
    const breach = lines(page.el, '#signup-password-rules').at(-1)!;
    expect(breach).toEqual({ text: 'Still needed: Found in a data breach: choose a different one', state: 'unmet' });
    const create = [...page.el.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Create account')!;
    expect(create.disabled).toBe(false);
  });

  it('the reset: the checklist under the new password, and the code lifetime from the policy', async () => {
    const page = await signInPage({ 'POST /login/password-reset/request': ok({ ok: true }) });
    await page.click('Forgot password?');
    page.el.querySelector<HTMLInputElement>('#reset-email')!.value = 'ada@example.com';
    await page.click('Send code');
    expect(page.api.sent('POST /login/password-reset/request')).toHaveLength(1);
    expect(page.el.textContent).toContain('It expires in 15 minutes.');
    expect(page.el.querySelector('#new-password')!.getAttribute('aria-describedby')).toBe('new-password-rules');
    expect(lines(page.el, '#new-password-rules')[0]!.text).toBe('Still needed: At least 12 characters');
  });
});

describe('the live password checklist on the invitation page', () => {
  const TOKEN = 'sso_iv_4Qm3x8ZtYb2Lk9WcPd7Rn1Hs6Jf0Gv5Ue3Ta8Oy2Ix_1a2B3c';
  const INVITATION = { email: 'ada@example.com', name: 'Ada', tenant_name: 'Acme', tenant_slug: 'acme', expires_at: '2026-12-17T10:00:00Z' };

  it('checks with the invitation', async () => {
    vi.spyOn(inviteBrowser, 'assign').mockImplementation(() => undefined);
    const api = fakeApi({
      'POST /login/invitation/lookup': ok(INVITATION), 'POST /login/invitation/policy': ok(policy()),
      'POST /login/password-check': ok({ failed: [], breached: false }),
    });
    history.replaceState(null, '', `/invite#${TOKEN}`);
    const fixture = TestBed.createComponent(InvitePage);
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    // A short email name ("ada") is not matched inside passwords; the rule still reads plainly.
    expect(lines(el, '#invite-password-rules').map((l) => l.text)).toContain('Still needed: Not your email address');
    vi.useFakeTimers();
    await type(fixture, el.querySelector<HTMLInputElement>('#invite-password')!, 'river stone 42 lamp');
    expect(api.sent('POST /login/password-check')[0]!.body).toEqual({ password: 'river stone 42 lamp', invitation: TOKEN });
    expect(lines(el, '#invite-password-rules').at(-1)!.state).toBe('met');
  });
});

describe('the live password checklist on the account page', () => {
  const OVERVIEW = {
    user: { email: 'adalovelace@example.com', name: 'Ada', email_verified: true }, mfa: { totp: false, recovery_codes_left: 0 },
    authenticators: [], sessions: [], passkeys: [],
  };

  it('checks with the account\'s project, and the server has the last word on a rule', async () => {
    const api = fakeApi({
      'GET /account/overview': ok(OVERVIEW), 'GET /account/identity': ok({ status: 'none' }), 'GET /account/apps': ok({ apps: [] }),
      'GET /account/policy': ok({ ...policy(), password: { set: true, changed_at: '2026-11-01T10:00:00Z', expires_at: null } }),
      'POST /login/password-check': ok({ failed: ['contains_project'], breached: false }),
    });
    history.replaceState(null, '', '/account?tenant=acme');
    const fixture = TestBed.createComponent(AccountPage);
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    vi.useFakeTimers();
    await type(fixture, el.querySelector<HTMLInputElement>('#next-password')!, 'river stone 42 lamp');
    expect(api.sent('POST /login/password-check')[0]!.body).toEqual({ password: 'river stone 42 lamp', tenant: 'acme' });
    expect(lines(el, '#next-password-rules').find((l) => l.text.includes('Acme'))!.state).toBe('unmet');
  });
});
