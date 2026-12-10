import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { InvitePage, inviteBrowser } from './invite';
import { fail, fakeApi, held, offline, ok } from '../testing/fake-api';
import { attestationCredential, stubWebAuthn } from '../testing/webauthn';

const TOKEN = 'sso_iv_4Qm3x8ZtYb2Lk9WcPd7Rn1Hs6Jf0Gv5Ue3Ta8Oy2Ix_1a2B3c';
const INVITATION = { email: 'ada@example.com', name: 'Ada', tenant_name: 'Acme', tenant_slug: 'acme', expires_at: '2026-12-17T10:00:00Z' };
const ACCOUNT = 'http://localhost:7000/account?tenant=acme&welcome=1';
const PASSWORD = 'correct horse battery staple';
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
const ENROLL_ROUTES = {
  'POST /login/invitation/accept': ok({ enroll_token: 'e1' }),
  'POST /login/passkey/confirm/send': ok({ sent_to: 'a***@example.com' }),
  'POST /login/passkey/confirm/verify': ok(),
  'POST /login/passkey/register/options': ok(CREATION_OPTIONS),
  'POST /login/passkey/register': ok(),
  'POST /login/continue': ok({ redirect_to: ACCOUNT }),
};

async function render(routes: Parameters<typeof fakeApi>[0] = {}, hash = `#${TOKEN}`) {
  const assign = vi.spyOn(inviteBrowser, 'assign').mockImplementation(() => undefined);
  const api = fakeApi({ 'POST /login/invitation/lookup': ok(INVITATION), ...routes });
  history.replaceState(null, '', `/invite${hash}`);
  const fixture = TestBed.createComponent(InvitePage);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const page = {
    fixture, el, api, assign,
    heading: () => el.querySelector('h1')?.textContent?.trim(),
    text: () => el.textContent!.replace(/\s+/g, ' '),
    alert: () => el.querySelector('[role="alert"]')?.textContent?.trim(),
    button: (label: string) => {
      const found = [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === label);
      if (!found) throw new Error(`no "${label}" button`);
      return found;
    },
    async click(label: string) {
      page.button(label).click();
      await settle();
    },
    async submit(password: string, confirm = password) {
      el.querySelector<HTMLInputElement>('#invite-password')!.value = password;
      el.querySelector<HTMLInputElement>('#invite-confirm')!.value = confirm;
      el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await settle();
    },
  };
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  return page;
}

describe('InvitePage', () => {
  describe('opening the link', () => {
    it('looks the invitation up and asks for a password', async () => {
      const page = await render();
      expect(page.api.sent('POST /login/invitation/lookup')[0]!.body).toEqual({ token: TOKEN });
      expect(page.heading()).toBe('Join Acme');
      expect(page.text()).toContain("You've been invited to geeth.world as ada@example.com.");
      expect(page.el.querySelector<HTMLInputElement>('#invite-password')!.autocomplete).toBe('new-password');
      expect(page.el.querySelector<HTMLInputElement>('input[name="username"]')!.value).toBe('ada@example.com');
      expect(page.button('Create account').disabled).toBe(false);
    });

    it('takes the token out of the address bar at once', async () => {
      await render();
      expect(location.hash).toBe('');
      expect(location.pathname).toBe('/invite');
    });

    it('shows a wait state while the invitation is checked', async () => {
      const reply = held(ok(INVITATION));
      const page = await render({ 'POST /login/invitation/lookup': reply.route });
      expect(page.el.querySelector('[role="status"]')!.textContent).toBe('Checking your invitation…');
      reply.release();
      await vi.waitFor(() => expect(page.heading()).toBe('Join Acme'));
      await page.fixture.whenStable();
    });

    it('explains an invitation that can no longer be used', async () => {
      const page = await render({ 'POST /login/invitation/lookup': fail(400, 'invalid_invitation', { error_description: 'No longer valid.' }) });
      expect(page.heading()).toBe("This invitation can't be used");
      expect(page.text()).toContain('Ask the person who invited you to send a new invitation.');
      expect(page.alert()).toBeUndefined();
    });

    it('does not ask the server about a link without a token', async () => {
      const page = await render({}, '');
      expect(page.heading()).toBe("This invitation can't be used");
      expect(page.api.requests).toEqual([]);
    });

    it('offers to try again when geeth.world cannot be reached', async () => {
      const page = await render({ 'POST /login/invitation/lookup': [offline, ok(INVITATION)] as never });
      expect(page.heading()).toBe("Can't check your invitation");
      expect(page.alert()).toBe("Can't reach geeth.world. Check your connection and try again.");
      await page.click('Try again');
      expect(page.heading()).toBe('Join Acme');
    });
  });

  describe('choosing a password', () => {
    it('checks the length and that both passwords match before sending', async () => {
      const page = await render();
      await page.submit('short');
      expect(page.alert()).toBe('Use at least 10 characters.');
      await page.submit(PASSWORD, `${PASSWORD}!`);
      expect(page.alert()).toBe("The passwords don't match.");
      expect(page.api.sent('POST /login/invitation/accept')).toEqual([]);
    });

    it('activates the account and goes to the account page', async () => {
      const page = await render({ 'POST /login/invitation/accept': ok({ redirect_to: ACCOUNT }) });
      await page.submit(PASSWORD);
      expect(page.api.sent('POST /login/invitation/accept')[0]!.body).toEqual({ token: TOKEN, password: PASSWORD });
      expect(page.assign).toHaveBeenCalledWith(ACCOUNT);
      expect(page.text()).toContain('Opening your account…');
    });

    it('keeps the form busy while the account is activated', async () => {
      const reply = held(ok({ redirect_to: ACCOUNT }));
      const page = await render({ 'POST /login/invitation/accept': reply.route });
      await page.submit(PASSWORD);
      expect(page.button('Activating your account…').disabled).toBe(true);
      reply.release();
      await vi.waitFor(() => expect(page.assign).toHaveBeenCalledWith(ACCOUNT));
      await page.fixture.whenStable();
    });

    it('says which password rule failed', async () => {
      const page = await render({
        'POST /login/invitation/accept': fail(400, 'weak_password', { error_description: 'This password appears in known data breaches.' }),
      });
      await page.submit(PASSWORD);
      expect(page.alert()).toBe('This password appears in known data breaches.');
      expect(page.heading()).toBe('Join Acme');
    });

    it('shows the invalid page when the invitation stopped working meanwhile', async () => {
      const page = await render({ 'POST /login/invitation/accept': fail(400, 'invalid_invitation') });
      await page.submit(PASSWORD);
      expect(page.heading()).toBe("This invitation can't be used");
    });

    it('reports too many attempts', async () => {
      const page = await render({ 'POST /login/invitation/accept': fail(429, 'too_many_attempts') });
      await page.submit(PASSWORD);
      expect(page.alert()).toBe('Too many attempts. Wait 15 minutes, then try again.');
    });

    it('says the account is ready when a second step is still owed', async () => {
      const page = await render({ 'POST /login/invitation/accept': ok({ mfa_required: true, methods: ['email'] }) });
      await page.submit(PASSWORD);
      expect(page.heading()).toBe('Your account is ready');
      expect(page.assign).not.toHaveBeenCalled();
    });
  });

  describe('adding a passkey after activating', () => {
    it('goes straight on in a browser without passkeys', async () => {
      const page = await render(ENROLL_ROUTES);
      await page.submit(PASSWORD);
      expect(page.api.sent('POST /login/continue')[0]!.body).toEqual({ enroll_token: 'e1' });
      expect(page.assign).toHaveBeenCalledWith(ACCOUNT);
    });

    it('offers a passkey, confirms by email, then adds it and goes on', async () => {
      const webauthn = stubWebAuthn();
      webauthn.create.mockResolvedValue(attestationCredential(['internal'], 'platform'));
      const page = await render(ENROLL_ROUTES);
      await page.submit(PASSWORD);
      expect(page.heading()).toBe('Sign in faster next time');

      await page.click('Add a passkey');
      expect(page.api.sent('POST /login/passkey/confirm/send')[0]!.body).toEqual({ enroll_token: 'e1' });
      expect(page.heading()).toBe("Confirm it's you");
      expect(page.text()).toContain('a***@example.com');

      page.el.querySelector<HTMLInputElement>('#confirm-code')!.value = '123456';
      page.el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await vi.waitFor(() => expect(page.assign).toHaveBeenCalledWith(ACCOUNT));
      expect(page.api.sent('POST /login/passkey/confirm/verify')[0]!.body).toEqual({ enroll_token: 'e1', code: '123456' });
      expect(page.api.sent('POST /login/passkey/register')[0]!.body).toMatchObject({ enroll_token: 'e1', credential: { id: 'cred-1' } });
      expect(webauthn.create).toHaveBeenCalledTimes(1);
    });

    it('asks for the 6-digit code before sending it', async () => {
      stubWebAuthn();
      const page = await render(ENROLL_ROUTES);
      await page.submit(PASSWORD);
      await page.click('Add a passkey');
      page.el.querySelector<HTMLInputElement>('#confirm-code')!.value = '12';
      page.el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await page.fixture.whenStable();
      expect(page.alert()).toBe('Enter the 6-digit code from the email.');
      expect(page.api.sent('POST /login/passkey/confirm/verify')).toEqual([]);
    });

    it('lets a cancelled device prompt be tried again without a new code', async () => {
      const webauthn = stubWebAuthn();
      webauthn.create.mockRejectedValueOnce(new DOMException('cancelled', 'NotAllowedError'));
      const page = await render(ENROLL_ROUTES);
      await page.submit(PASSWORD);
      await page.click('Add a passkey');
      page.el.querySelector<HTMLInputElement>('#confirm-code')!.value = '123456';
      page.el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await vi.waitFor(() => expect(page.alert()).toBe('Passkey not added. Try again or choose “Not now”.'));
      webauthn.create.mockResolvedValue(attestationCredential());
      page.el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await vi.waitFor(() => expect(page.assign).toHaveBeenCalledWith(ACCOUNT));
      expect(page.api.sent('POST /login/passkey/confirm/verify')).toHaveLength(1);
    });

    it('goes on without a passkey after "Not now"', async () => {
      stubWebAuthn();
      const page = await render(ENROLL_ROUTES);
      await page.submit(PASSWORD);
      await page.click('Not now');
      expect(page.api.sent('POST /login/passkey/confirm/send')).toEqual([]);
      expect(page.assign).toHaveBeenCalledWith(ACCOUNT);
    });

    it('says the account is ready when the passkey step has timed out', async () => {
      stubWebAuthn();
      const page = await render({ ...ENROLL_ROUTES, 'POST /login/continue': fail(400, 'login_expired') });
      await page.submit(PASSWORD);
      await page.click('Not now');
      expect(page.heading()).toBe('Your account is ready');
    });
  });
});
