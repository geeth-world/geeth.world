import { TestBed } from '@angular/core/testing';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { AccountPage } from './account';
import { encodeQr } from './qr';
import { browser } from './apps-api';
import { API_ORIGIN, fail, fakeApi, held, offline, ok } from '../testing/fake-api';

const SESSIONS = [
  { id: 's1', current: true, device: 'Chrome on Windows', ip: '203.0.113.7', signed_in_at: '2026-12-01T10:00:00Z', last_active_at: '2026-12-04T09:30:00Z', strong: true },
  { id: 's2', current: false, device: 'Safari on iOS', ip: null, signed_in_at: '2026-11-20T08:00:00Z', last_active_at: '2026-11-21T08:15:00Z', strong: false },
];

const overview = (patch: Record<string, unknown> = {}) => ({
  user: { email: 'ada@example.com', name: 'Ada', email_verified: true },
  mfa: { totp: false, recovery_codes_left: 0 },
  authenticators: [],
  sessions: SESSIONS,
  passkeys: [],
  ...patch,
});

const TOTP_SETUP = { secret: 'JBSWY3DPEHPK3PXP', otpauth_uri: 'otpauth://totp/geeth.world:ada?secret=JBSWY3DPEHPK3PXP&issuer=geeth.world' };
const CODES = ['aaaa-1111', 'bbbb-2222', 'cccc-3333'];

/** The page's date format, in whatever locale and time zone the tests run. */
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

async function render(routes: Parameters<typeof fakeApi>[0] = {}, search = '?tenant=acme') {
  const api = fakeApi({
    'GET /account/overview': ok(overview()), 'GET /account/identity': ok({ status: 'none' }), 'GET /account/apps': ok({ apps: [] }), ...routes,
  });
  history.replaceState(null, '', `/account${search}`);
  const fixture = TestBed.createComponent(AccountPage);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    el,
    api,
    text: () => el.textContent!.replace(/\s+/g, ' '),
    /** Clicks the first button with this label (optionally within the nth list item) and waits. */
    async click(label: string, within: Element = el) {
      button(within, label).click();
      await fixture.whenStable();
    },
  };
}

const button = (root: Element, label: string) => {
  const found = [...root.querySelectorAll('button')].find((b) => b.textContent!.trim() === label);
  if (!found) throw new Error(`no "${label}" button`);
  return found;
};

const items = (el: HTMLElement) => [...el.querySelectorAll('ul.list > li')];

function stubConfirm(answer: boolean) {
  const confirm = vi.fn((_question: string) => answer);
  vi.stubGlobal('confirm', confirm);
  return confirm;
}

/** The ID check polls with setInterval; only that is faked, so requests and rendering run as usual. */
const fakeIntervals = () => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });

function stubClipboard() {
  const writeText = vi.fn(async (_text: string) => undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  onTestFinished(() => {
    delete (navigator as { clipboard?: unknown }).clipboard;
  });
  return writeText;
}

describe('AccountPage', () => {
  describe('loading', () => {
    it('shows "Loading…" until the account arrives', async () => {
      const reply = held(ok(overview()));
      const { fixture, el } = await render({ 'GET /account/overview': reply.route });
      expect(el.querySelector('[role="status"]')!.textContent).toBe('Loading…');
      reply.release();
      await vi.waitFor(() => expect(el.querySelector('h1')?.textContent).toBe('Your account'));
      await fixture.whenStable();
    });

    it('reads the account and the ID check for the tenant in the address', async () => {
      const { api } = await render({}, '?tenant=art%20studio');
      expect(api.requests.map((r) => `${r.method} ${r.path}`)).toEqual([
        'GET /account/overview?tenant=art%20studio',
        'GET /account/identity?tenant=art%20studio',
        'GET /account/policy?tenant=art%20studio',
        'GET /account/apps?tenant=art%20studio',
      ]);
      expect(api.requests[0]!.init.credentials).toBe('include');
    });

    it('works without a tenant', async () => {
      const { api } = await render({}, '');
      expect(api.requests[0]!.path).toBe('/account/overview?tenant=');
    });

    it('explains how to sign in when there is no session', async () => {
      const { el, text } = await render({ 'GET /account/overview': fail(401, 'not_signed_in') });
      expect(el.querySelector('h1')!.textContent).toBe('Your account');
      expect(text()).toContain("You're not signed in here.");
      expect(el.querySelector('h2')).toBeNull();
    });

    it('says something went wrong when the account cannot be loaded', async () => {
      const { el } = await render({ 'GET /account/overview': offline });
      expect(el.querySelector('h1')!.textContent).toBe('Your account');
      expect(el.querySelector('[role="alert"]')?.textContent).toBe('Something went wrong. Try again.');
      expect(el.querySelector('h2')).toBeNull();
    });

    it("shows the server's explanation when the account cannot be loaded", async () => {
      const { el } = await render({ 'GET /account/overview': fail(503, 'unavailable', { error_description: 'Down for maintenance. Back soon.' }) });
      expect(el.querySelector('[role="alert"]')?.textContent).toBe('Down for maintenance. Back soon.');
    });

    it('still shows the account when only the ID check fails to load', async () => {
      const { el, text } = await render({ 'GET /account/identity': fail(500, 'server_error') });
      expect(el.querySelector('[role="alert"]')!.textContent).toBe('Something went wrong. Try again.');
      expect(text()).toContain('Where you\'re signed in');
      expect(button(el, 'Verify your ID')).toBeDefined();
    });
  });

  describe('account summary', () => {
    it('shows the email address, and says when it is not verified yet', async () => {
      const verified = await render();
      expect(verified.text()).toContain('ada@example.com');
      expect(verified.text()).not.toContain('email not verified yet');

      const unverified = await render({ 'GET /account/overview': ok(overview({ user: { email: 'bob@example.com', name: null, email_verified: false } })) });
      expect(unverified.text()).toContain('bob@example.com · email not verified yet');
    });

    it('shows initials from the name, or the first letter of the email when there is no name', async () => {
      const named = await render({ 'GET /account/overview': ok(overview({ user: { email: 'ada@example.com', name: 'ada king lovelace', email_verified: true } })) });
      expect(named.el.querySelector('.avatar')!.textContent!.trim()).toBe('AK');
      expect(named.el.querySelector('.avatar')!.getAttribute('aria-hidden')).toBe('true');
      const single = await render();
      expect(single.el.querySelector('.avatar')!.textContent!.trim()).toBe('A');
      const unnamed = await render({ 'GET /account/overview': ok(overview({ user: { email: 'bob@example.com', name: '  ', email_verified: true } })) });
      expect(unnamed.el.querySelector('.avatar')!.textContent!.trim()).toBe('B');
    });

    it('marks two-step verification On or Off at a glance', async () => {
      const off = await render();
      expect(off.el.querySelector('.pill')!.textContent!.trim()).toBe('Off');
      const on = await render({ 'GET /account/overview': ok(overview({ mfa: { totp: true, recovery_codes_left: 8 } })) });
      expect(on.el.querySelector('.pill')!.textContent!.trim()).toBe('On');
      expect(on.el.querySelector('.pill')!.classList).toContain('on');
    });

    it('ends with advice about devices it does not recognize', async () => {
      const { text } = await render();
      expect(text()).toContain("Don't recognize a device or passkey? Remove it and reset your password.");
    });
  });

  describe('sessions', () => {
    it('lists each device with its dates, marking this one', async () => {
      const { el } = await render();
      const [current, other] = items(el).map((li) => li.textContent!.replace(/\s+/g, ' '));
      expect(current).toContain('Chrome on Windows');
      expect(current).toContain('This device');
      expect(current).toContain(`Signed in ${when(SESSIONS[0]!.signed_in_at)} · active ${when(SESSIONS[0]!.last_active_at)} · 203.0.113.7`);
      expect(other).toContain('Safari on iOS');
      expect(other).not.toContain('This device');
      expect(other).toContain(`Signed in ${when(SESSIONS[1]!.signed_in_at)} · active ${when(SESSIONS[1]!.last_active_at)}`);
      expect(other).not.toContain('·  ·');
    });

    it('signs another device out after asking, then reloads the list', async () => {
      const confirm = stubConfirm(true);
      const { el, api, click } = await render({ 'POST /account/sessions/revoke': ok() });
      api.on('GET /account/overview', ok(overview({ sessions: [SESSIONS[0]] })));
      await click('Sign out', items(el)[1]!);

      expect(confirm).toHaveBeenCalledWith('Sign out of Safari on iOS? Every app on it will be signed out.');
      expect(api.sent('POST /account/sessions/revoke')[0]!.body).toEqual({ tenant: 'acme', session_id: 's2' });
      expect(api.sent('GET /account/overview')).toHaveLength(2);
      expect(items(el)).toHaveLength(1);
    });

    it('signs out of this device and its apps, then shows the signed-out page', async () => {
      const confirm = stubConfirm(true);
      const { el, text, api, click } = await render({ 'POST /account/sign-out': ok({ signed_out: true, next: null }) });
      await click('Sign out', items(el)[0]!);
      expect(confirm).toHaveBeenCalledWith('Sign out of this device?');
      expect(api.sent('POST /account/sign-out')[0]!.body).toEqual({ tenant: 'acme' });
      expect(api.sent('POST /account/sessions/revoke')).toHaveLength(0);
      expect(text()).toContain("You're not signed in here.");
      expect(api.sent('GET /account/overview')).toHaveLength(1);
    });

    it("goes to the auth server's page that signs the apps out in the browser", async () => {
      stubConfirm(true);
      const assign = vi.spyOn(browser, 'assign').mockImplementation(() => undefined);
      onTestFinished(() => assign.mockRestore());
      const page = `${API_ORIGIN}/logout/apps?plan=p1`;
      const { el, click } = await render({ 'POST /account/sign-out': ok({ signed_out: true, next: page }) });
      await click('Sign out', items(el)[0]!);
      expect(assign).toHaveBeenCalledWith(page);
    });

    it('never follows a sign-out page on another site', async () => {
      stubConfirm(true);
      const assign = vi.spyOn(browser, 'assign').mockImplementation(() => undefined);
      onTestFinished(() => assign.mockRestore());
      const { el, text, click } = await render({ 'POST /account/sign-out': ok({ signed_out: true, next: 'https://evil.example/logout' }) });
      await click('Sign out', items(el)[0]!);
      expect(assign).not.toHaveBeenCalled();
      expect(text()).toContain("You're not signed in here.");
    });

    it('does nothing when the question is cancelled', async () => {
      stubConfirm(false);
      const { el, api, click } = await render();
      await click('Sign out', items(el)[1]!);
      expect(api.requests).toHaveLength(4); // overview, identity, policy, apps: nothing more
    });
  });

  describe('when Geeth LLC support is signed in as this person', () => {
    const imp = { actor_name: 'Sam Support', actor_email: 'sam@geeth.world', ends_at: '2026-12-10T10:15:00Z' };

    it('says so at the top, with who and until when', async () => {
      const { el, text } = await render({ 'GET /account/overview': ok(overview({ impersonation: imp })) });
      const banner = el.querySelector('.support-banner')!;
      expect(banner.getAttribute('role')).toBe('status');
      expect(text()).toContain('Geeth LLC support (Sam Support) is signed in as this user.');
      expect(text()).toContain(`This ends by ${when(imp.ends_at)}.`);
    });

    it('names support by email when there is no name', async () => {
      const { text } = await render({ 'GET /account/overview': ok(overview({ impersonation: { ...imp, actor_name: null } })) });
      expect(text()).toContain('Geeth LLC support (sam@geeth.world) is signed in as this user.');
    });

    it('ends the session from the banner', async () => {
      const { api, text, click } = await render({ 'GET /account/overview': ok(overview({ impersonation: imp })), 'POST /account/impersonation/end': ok({ ok: true }) });
      await click('End now');
      expect(api.sent('POST /account/impersonation/end')[0]!.body).toEqual({ tenant: 'acme' });
      expect(text()).toContain("You're not signed in here.");
    });

    it('shows no banner for the person themself', async () => {
      const { el } = await render({ 'GET /account/overview': ok(overview({ impersonation: null })) });
      expect(el.querySelector('.support-banner')).toBeNull();
    });

    it("shows the server's refusal when a change is tried", async () => {
      stubConfirm(true);
      const { el, text, click } = await render({
        'GET /account/overview': ok(overview({ impersonation: imp })),
        'POST /account/sessions/revoke': fail(403, 'access_denied', { error_description: 'Geeth LLC support is signed in as this person and cannot change their account.' }),
      });
      await click('Sign out', items(el)[1]!);
      expect(text()).toContain('Geeth LLC support is signed in as this person and cannot change their account.');
    });
  });

  describe('my apps', () => {
    it('shows the apps this person can open, above where they are signed in', async () => {
      const { el } = await render({
        'GET /account/apps': ok({ apps: [{ id: 'books', name: 'Books', launch_url: 'https://books.example.com/auth/login' }] }),
      });
      await vi.waitFor(() => expect(el.querySelector('a.app-tile')).not.toBeNull());
      const headings = [...el.querySelectorAll('h2')].map((h) => h.textContent);
      expect(headings.slice(0, 2)).toEqual(['My apps', "Where you're signed in"]);
      expect(el.querySelector('a.app-tile')!.getAttribute('href')).toBe('https://books.example.com/auth/login');
    });

    it('keeps the rest of the page working when the apps cannot be loaded', async () => {
      const { el, text } = await render({ 'GET /account/apps': fail(500, 'server_error') });
      await vi.waitFor(() => expect(text()).toContain("Your apps couldn't be loaded right now."));
      expect(el.querySelector('[role="alert"]')).toBeNull();
      expect(items(el)).toHaveLength(2);
    });
  });

  describe('after accepting an invitation', () => {
    it('welcomes the person and suggests two-step verification', async () => {
      const { el, text } = await render({}, '?tenant=acme&welcome=1');
      expect(el.querySelector('.notice.ok')).not.toBeNull();
      expect(text()).toContain('Your account is ready. Protect it with two-step verification below: an authenticator app or a paired phone.');
    });

    it('only says the account is ready when two-step verification is already on', async () => {
      const { el } = await render({ 'GET /account/overview': ok(overview({ mfa: { totp: true, recovery_codes_left: 10 } })) }, '?tenant=acme&welcome=1');
      expect(el.querySelector('.notice.ok')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('Your account is ready.');
    });

    it('shows no welcome on an ordinary visit', async () => {
      const { el } = await render();
      expect(el.querySelector('.notice')).toBeNull();
    });
  });

  describe('passkeys', () => {
    const PASSKEYS = [
      { id: 'pk1', name: 'iCloud Keychain', synced: true, created_at: '2026-10-01T12:00:00Z', last_used_at: '2026-12-03T18:45:00Z' },
      { id: 'pk2', name: 'YubiKey 5C', synced: false, created_at: '2026-11-02T12:00:00Z', last_used_at: null },
    ];

    it('says when there are none yet', async () => {
      const { text } = await render();
      expect(text()).toContain("No passkeys yet. You'll be offered one the next time you sign in with your password.");
    });

    it('lists each passkey with its dates, marking synced ones', async () => {
      const { el } = await render({ 'GET /account/overview': ok(overview({ sessions: [], passkeys: PASSKEYS })) });
      const [synced, key] = items(el).map((li) => li.textContent!.replace(/\s+/g, ' '));
      expect(synced).toContain('iCloud Keychain');
      expect(synced).toContain('Synced');
      expect(synced).toContain(`Added ${when(PASSKEYS[0]!.created_at)} · last used ${when(PASSKEYS[0]!.last_used_at!)}`);
      expect(key).toContain('YubiKey 5C');
      expect(key).not.toContain('Synced');
      expect(key).not.toContain('last used');
    });

    it('removes a passkey after asking, then reloads', async () => {
      const confirm = stubConfirm(true);
      const { el, api, click } = await render({
        'GET /account/overview': [ok(overview({ sessions: [], passkeys: PASSKEYS })), ok(overview({ sessions: [], passkeys: [PASSKEYS[0]] }))],
        'POST /account/passkeys/delete': ok(),
      });
      await click('Remove', items(el)[1]!);
      expect(confirm).toHaveBeenCalledWith('Remove the passkey "YubiKey 5C"? You won\'t be able to sign in with it any more.');
      expect(api.sent('POST /account/passkeys/delete')[0]!.body).toEqual({ tenant: 'acme', credential_id: 'pk2' });
      expect(items(el)).toHaveLength(1);
    });

    it('keeps the passkey when the question is cancelled', async () => {
      stubConfirm(false);
      const { el, api, click } = await render({ 'GET /account/overview': ok(overview({ sessions: [], passkeys: PASSKEYS })) });
      await click('Remove', items(el)[0]!);
      expect(api.sent('POST /account/passkeys/delete')).toHaveLength(0);
    });
  });

  describe('two-step verification', () => {
    async function settingUp() {
      const page = await render({ 'POST /account/totp/setup': ok(TOTP_SETUP) });
      await page.click('Set up an authenticator app');
      return page;
    }

    it('offers to set up an authenticator app when it is off', async () => {
      const { text } = await render();
      expect(text()).toContain('Add a code from an authenticator app as a second step after your password.');
    });

    it('shows a QR code, the grouped setup key and a link for the app', async () => {
      const { el, text, api } = await settingUp();
      expect(api.sent('POST /account/totp/setup')[0]!.body).toEqual({ tenant: 'acme' });
      const svg = el.querySelector('svg[aria-label="QR code for your authenticator app"]')!;
      const size = encodeQr(TOTP_SETUP.otpauth_uri).size + 8;
      expect(svg.getAttribute('viewBox')).toBe(`0 0 ${size} ${size}`);
      expect(svg.querySelector('path')!.getAttribute('d')).toMatch(/^M4 4h1v1h-1z/);
      expect(el.querySelector('code.key')!.textContent).toBe('JBSW Y3DP EHPK 3PXP');
      expect(el.querySelector<HTMLAnchorElement>('a[href^="otpauth:"]')!.getAttribute('href')).toBe(TOTP_SETUP.otpauth_uri);
      expect(text()).toContain('Enter the 6-digit code the app shows.');
    });

    it('still shows the setup key when the link is too long for a QR code', async () => {
      const long = { secret: 'ABCDEFGH', otpauth_uri: `otpauth://totp/x?secret=ABCDEFGH&issuer=${'x'.repeat(250)}` };
      const { el, click } = await render({ 'POST /account/totp/setup': ok(long) });
      await click('Set up an authenticator app');
      expect(el.querySelector('svg.qr')).toBeNull();
      expect(el.querySelector('code.key')!.textContent).toBe('ABCD EFGH');
    });

    it('turns it on with the code, then shows the recovery codes once', async () => {
      const { el, api, click } = await settingUp();
      api.on('POST /account/totp/confirm', ok({ recovery_codes: CODES }));
      api.on('GET /account/overview', ok(overview({ mfa: { totp: true, recovery_codes_left: 3 } })));
      el.querySelector<HTMLInputElement>('input[aria-label="Code from the app"]')!.value = ' 123456 ';
      await click('Turn on');

      expect(api.sent('POST /account/totp/confirm')[0]!.body).toEqual({ tenant: 'acme', code: '123456' });
      expect(el.querySelector('pre.codes')!.textContent).toBe(CODES.join('\n'));
      expect(el.querySelector('svg.qr')).toBeNull();

      await click("I've saved them");
      expect(el.querySelector('pre.codes')).toBeNull();
      expect(el.textContent).toContain('3 recovery codes left.');
    });

    it('copies the recovery codes', async () => {
      const writeText = stubClipboard();
      const { el, api, click } = await settingUp();
      api.on('POST /account/totp/confirm', ok({ recovery_codes: CODES }));
      el.querySelector<HTMLInputElement>('input[aria-label="Code from the app"]')!.value = '123456';
      await click('Turn on');
      await click('Copy');
      expect(writeText).toHaveBeenCalledWith(CODES.join('\n'));
    });

    it('keeps the setup open and shows why when the code is wrong', async () => {
      const { el, api, click } = await settingUp();
      api.on('POST /account/totp/confirm', fail(400, 'invalid_code', { error_description: 'That code is wrong. Try the newest one.' }));
      await click('Turn on');
      expect(el.querySelector('[role="alert"]')!.textContent).toBe('That code is wrong. Try the newest one.');
      expect(el.querySelector('code.key')).not.toBeNull();
    });

    it('can cancel the setup', async () => {
      const { el, click } = await settingUp();
      await click('Cancel');
      expect(el.querySelector('code.key')).toBeNull();
      expect(button(el, 'Set up an authenticator app')).toBeDefined();
    });

    describe('when it is on', () => {
      const on = () => ok(overview({ mfa: { totp: true, recovery_codes_left: 7 } }));

      it('says how many recovery codes are left', async () => {
        const { text } = await render({ 'GET /account/overview': on() });
        expect(text()).toContain('On. Signing in with your password also asks for a code from your authenticator app. 7 recovery codes left.');
      });

      it('issues new recovery codes for a code from the app', async () => {
        const { el, api, click } = await render({ 'GET /account/overview': on(), 'POST /account/recovery-codes': ok({ recovery_codes: CODES }) });
        el.querySelector<HTMLInputElement>('input[placeholder="Code from the app"]')!.value = '654321 ';
        await click('New recovery codes');
        expect(api.sent('POST /account/recovery-codes')[0]!.body).toEqual({ tenant: 'acme', code: '654321' });
        expect(el.querySelector('pre.codes')!.textContent).toBe(CODES.join('\n'));
        expect(api.sent('GET /account/overview')).toHaveLength(2);
      });

      it('turns it off after asking', async () => {
        const confirm = stubConfirm(true);
        const { el, api, click } = await render({ 'GET /account/overview': [on(), ok(overview())], 'POST /account/totp/disable': ok() });
        el.querySelector<HTMLInputElement>('input[placeholder="Code from the app"]')!.value = '111222';
        await click('Turn off');
        expect(confirm).toHaveBeenCalledWith('Turn off two-step verification? Your password alone will sign you in.');
        expect(api.sent('POST /account/totp/disable')[0]!.body).toEqual({ tenant: 'acme', code: '111222' });
        expect(button(el, 'Set up an authenticator app')).toBeDefined();
      });

      it('stays on when the question is cancelled', async () => {
        stubConfirm(false);
        const { api, click } = await render({ 'GET /account/overview': on() });
        await click('Turn off');
        expect(api.sent('POST /account/totp/disable')).toHaveLength(0);
      });
    });
  });

  describe('phones that approve sign-ins', () => {
    const PHONES = [
      { id: 'd1', name: 'Pixel 9', paired_at: '2026-11-01T09:00:00Z', last_used_at: '2026-12-02T07:00:00Z' },
      { id: 'd2', name: 'iPhone 16', paired_at: '2026-11-15T09:00:00Z', last_used_at: null },
    ];

    it('invites pairing a phone when there is none', async () => {
      const { text } = await render();
      expect(text()).toContain('Approve sign-ins with a tap on your phone instead of typing codes.');
    });

    it('lists the paired phones with their dates', async () => {
      const { el } = await render({ 'GET /account/overview': ok(overview({ sessions: [], authenticators: PHONES })) });
      const [pixel, iphone] = items(el).map((li) => li.textContent!.replace(/\s+/g, ' '));
      expect(pixel).toContain('Pixel 9');
      expect(pixel).toContain(`Paired ${when(PHONES[0]!.paired_at)} · last used ${when(PHONES[0]!.last_used_at!)}`);
      expect(iphone).toContain('iPhone 16');
      expect(iphone).toContain(`Paired ${when(PHONES[1]!.paired_at)}`);
      expect(iphone).not.toContain('last used');
    });

    it('shows a pairing QR code and a link to copy', async () => {
      const writeText = stubClipboard();
      const link = 'geethauth://pair?code=abc123';
      const { el, api, click } = await render({ 'POST /account/authenticator/pair': ok({ pairing_link: link }) });
      await click('Pair a phone');
      expect(api.sent('POST /account/authenticator/pair')[0]!.body).toEqual({ tenant: 'acme' });
      expect(el.querySelector('svg[aria-label="Pairing QR code"]')).not.toBeNull();
      expect(el.querySelector('pre.codes')).toBeNull();
      await click('copy link');
      expect(writeText).toHaveBeenCalledWith(link);
    });

    it('shows recovery codes with the first phone', async () => {
      const { el, click } = await render({ 'POST /account/authenticator/pair': ok({ pairing_link: 'geethauth://pair?code=1', recovery_codes: CODES }) });
      await click('Pair a phone');
      expect(el.querySelector('pre.codes')!.textContent).toBe(CODES.join('\n'));
    });

    it('reloads the list when pairing is done', async () => {
      const { el, api, click } = await render({ 'POST /account/authenticator/pair': ok({ pairing_link: 'geethauth://pair?code=1' }) });
      await click('Pair a phone');
      api.on('GET /account/overview', ok(overview({ sessions: [], authenticators: [PHONES[0]] })));
      await click('Done');
      await vi.waitFor(() => expect(el.textContent).toContain('Pixel 9'));
      expect(el.querySelector('svg[aria-label="Pairing QR code"]')).toBeNull();
    });

    it('removes a phone after asking', async () => {
      const confirm = stubConfirm(true);
      const { el, api, click } = await render({
        'GET /account/overview': [ok(overview({ sessions: [], authenticators: PHONES })), ok(overview({ sessions: [], authenticators: [PHONES[0]] }))],
        'POST /account/authenticator/delete': ok(),
      });
      await click('Remove', items(el)[1]!);
      expect(confirm).toHaveBeenCalledWith('Remove "iPhone 16"? It will no longer be able to approve sign-ins.');
      expect(api.sent('POST /account/authenticator/delete')[0]!.body).toEqual({ tenant: 'acme', device_id: 'd2' });
      expect(items(el)).toHaveLength(1);
    });

    it('keeps the phone when the question is cancelled', async () => {
      stubConfirm(false);
      const { el, api, click } = await render({ 'GET /account/overview': ok(overview({ sessions: [], authenticators: PHONES })) });
      await click('Remove', items(el)[0]!);
      expect(api.sent('POST /account/authenticator/delete')).toHaveLength(0);
    });
  });

  describe('ID verification', () => {
    it('explains the check and offers to start it', async () => {
      const { el, text } = await render();
      expect(text()).toContain("Take a photo of your passport, driver's licence or ID card and a selfie");
      expect(button(el, 'Verify your ID').disabled).toBe(false);
    });

    it('shows a verified ID with its document, country and date', async () => {
      const at = '2026-11-30T16:20:00Z';
      const { text } = await render({ 'GET /account/identity': ok({ status: 'verified', document_type: 'driver_license', country: 'GB', verified_at: at }) });
      expect(text()).toContain(`Your ID is verified (driver's licence, GB), since ${when(at)}.`);
    });

    it('names documents it does not know as they are, and a missing one as "ID"', async () => {
      const odd = await render({ 'GET /account/identity': ok({ status: 'verified', document_type: 'residence_permit', country: 'DE', verified_at: null }) });
      expect(odd.text()).toContain('Your ID is verified (residence_permit, DE).');
      const none = await render({ 'GET /account/identity': ok({ status: 'verified', document_type: null, country: 'US' }) });
      expect(none.text()).toContain('Your ID is verified (ID, US).');
    });

    it('says the photos are waiting for review', async () => {
      const at = '2026-12-04T08:00:00Z';
      const { el, text } = await render({ 'GET /account/identity': ok({ status: 'pending', submitted_at: at }) });
      expect(text()).toContain(`Your ID photos were sent ${when(at)} and are waiting for review.`);
      expect(() => button(el, 'Verify your ID')).toThrow();
    });

    it('explains a rejected check and lets the person try again', async () => {
      const { el } = await render({ 'GET /account/identity': ok({ status: 'rejected', reason: 'The photo was blurry' }) });
      expect(el.querySelector('[role="alert"]')!.textContent!.replace(/\s+/g, ' ')).toBe('Your last ID check was not accepted: The photo was blurry. You can try again.');
      expect(button(el, 'Verify your ID')).toBeDefined();
    });

    it('shows a QR code and a link for the phone', async () => {
      const writeText = stubClipboard();
      const url = 'https://geeth.world/verify?s=capture-1';
      const { el, api, click } = await render({ 'POST /account/identity/start': ok({ capture_url: url }) });
      await click('Verify your ID');
      expect(api.sent('POST /account/identity/start')[0]!.body).toEqual({ tenant: 'acme' });
      expect(el.querySelector('svg[aria-label="QR code to continue on your phone"]')).not.toBeNull();
      expect(el.querySelector<HTMLAnchorElement>('a[href*="/verify"]')!.getAttribute('href')).toBe(url);
      await click('copy link');
      expect(writeText).toHaveBeenCalledWith(url);
    });

    it('checks every 4 seconds until the photos arrive, then stops', async () => {
      fakeIntervals();
      const { fixture, el, text, api, click } = await render({ 'POST /account/identity/start': ok({ capture_url: 'https://geeth.world/verify?s=1' }) });
      await click('Verify your ID');
      const checks = () => api.sent('GET /account/identity').length;
      expect(checks()).toBe(1);

      await vi.advanceTimersByTimeAsync(4_000);
      expect(checks()).toBe(2);
      expect(el.querySelector('svg.qr')).not.toBeNull();

      api.on('GET /account/identity', ok({ status: 'pending', submitted_at: '2026-12-04T08:00:00Z' }));
      await vi.advanceTimersByTimeAsync(4_000);
      expect(checks()).toBe(3);
      await vi.waitFor(() => expect(text()).toContain('waiting for review'));
      await fixture.whenStable();
      expect(el.querySelector('svg.qr')).toBeNull();

      await vi.advanceTimersByTimeAsync(20_000);
      expect(checks()).toBe(3);
    });

    it('keeps checking after a missed check', async () => {
      fakeIntervals();
      const { api, click } = await render({ 'POST /account/identity/start': ok({ capture_url: 'https://geeth.world/verify?s=1' }) });
      await click('Verify your ID');
      api.on('GET /account/identity', [offline, ok({ status: 'none' })]);
      await vi.advanceTimersByTimeAsync(8_000);
      expect(api.sent('GET /account/identity')).toHaveLength(3);
    });

    it('stops checking when cancelled', async () => {
      fakeIntervals();
      const { el, api, click } = await render({ 'POST /account/identity/start': ok({ capture_url: 'https://geeth.world/verify?s=1' }) });
      await click('Verify your ID');
      await click('Cancel');
      expect(el.querySelector('svg.qr')).toBeNull();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(api.sent('GET /account/identity')).toHaveLength(1);
    });

    it('stops checking when the page goes away', async () => {
      fakeIntervals();
      const { fixture, api, click } = await render({ 'POST /account/identity/start': ok({ capture_url: 'https://geeth.world/verify?s=1' }) });
      await click('Verify your ID');
      fixture.destroy();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(api.sent('GET /account/identity')).toHaveLength(1);
    });
  });

  describe('deleting the account', () => {
    /** Opens the confirmation (if it is not open yet) and types into it, as a person would. */
    async function typeConfirmation(page: Awaited<ReturnType<typeof render>>, value: string) {
      if (!page.el.querySelector('#delete-confirm')) await page.click('Delete account…');
      const input = page.el.querySelector<HTMLInputElement>('#delete-confirm')!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await page.fixture.whenStable();
      return input;
    }

    it('sits at the bottom of the page with a plain warning', async () => {
      const { el, text } = await render();
      const panels = [...el.querySelectorAll('section.panel')];
      expect(panels.at(-1)!.classList).toContain('danger-zone');
      expect(text()).toContain("Deleting your account can't be undone.");
      expect(el.querySelector('#delete-confirm')).toBeNull();
    });

    it('keeps the delete button off until the email is typed exactly', async () => {
      const page = await render();
      await typeConfirmation(page, 'ada@example');
      expect(button(page.el, 'Delete my account').disabled).toBe(true);
      await typeConfirmation(page, ' ADA@example.com ');
      expect(button(page.el, 'Delete my account').disabled).toBe(false);
      expect(page.text()).toContain('Type ada@example.com to confirm');
      expect(page.text()).toContain("It can't be undone");
    });

    it('deletes the account, then shows that it is gone', async () => {
      const page = await render({ 'POST /account/delete': ok({ deleted: true }) });
      await typeConfirmation(page, 'ada@example.com');
      await page.click('Delete my account');
      expect(page.api.sent('POST /account/delete')[0]!.body).toEqual({ tenant: 'acme', confirm_email: 'ada@example.com' });
      expect(page.text()).toContain('Your account was deleted');
      expect(page.text()).toContain('signed out everywhere');
      expect(page.el.querySelector('.profile')).toBeNull();
      expect(page.api.sent('GET /account/overview')).toHaveLength(1);
    });

    it('sends nothing when the form is submitted before the email matches', async () => {
      const page = await render();
      await typeConfirmation(page, 'someone@else.com');
      page.el.querySelector<HTMLFormElement>('section.danger-zone form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await page.fixture.whenStable();
      expect(page.api.sent('POST /account/delete')).toHaveLength(0);
      expect(page.el.querySelector('[role="alert"]')!.textContent).toBe('Type your email address exactly to confirm.');
    });

    it("shows the server's reason when the account can't be deleted yet", async () => {
      const reason = 'You are the only Super admin of Acme. In the admin console, hand it over to someone else or delete it, then try again.';
      const page = await render({ 'POST /account/delete': fail(409, 'last_owner', { error_description: reason }) });
      await typeConfirmation(page, 'ada@example.com');
      await page.click('Delete my account');
      expect(page.el.querySelector('[role="alert"]')!.textContent).toBe(reason);
      expect(page.text()).toContain('Your account');
      expect(page.el.querySelector('#delete-confirm')).not.toBeNull();
    });

    it('asks for a fresh sign-in when the last one is too old', async () => {
      const page = await render({
        'POST /account/delete': fail(403, 'reauth_required', { error_description: 'For your security, sign out and sign in again, then make this change.' }),
      });
      await typeConfirmation(page, 'ada@example.com');
      await page.click('Delete my account');
      expect(page.text()).toContain('sign out and sign in again');
      expect(page.text()).not.toContain('Your account was deleted');
    });

    it('closes the confirmation on cancel and forgets what was typed', async () => {
      const page = await render();
      await typeConfirmation(page, 'ada@example.com');
      await page.click('Cancel', page.el.querySelector('section.danger-zone')!);
      expect(page.el.querySelector('#delete-confirm')).toBeNull();
      await page.click('Delete account…');
      expect(page.el.querySelector<HTMLInputElement>('#delete-confirm')!.value).toBe('');
      expect(button(page.el, 'Delete my account').disabled).toBe(true);
    });

    it('is not offered while Geeth LLC support is signed in as this person', async () => {
      const imp = { actor_name: 'Sam Support', actor_email: 'sam@geeth.world', ends_at: '2026-12-10T10:15:00Z' };
      const { el } = await render({ 'GET /account/overview': ok(overview({ impersonation: imp })) });
      expect(el.querySelector('section.danger-zone')).toBeNull();
    });
  });

  describe('actions', () => {
    it('disables every button while one action runs', async () => {
      const reply = held(ok(TOTP_SETUP));
      const { fixture, el, click } = await render({ 'POST /account/totp/setup': reply.route });
      await click('Set up an authenticator app');
      // The account's own buttons; My apps (filters, favourites) works on its own.
      const buttons = [...el.querySelectorAll('button')].filter((b) => !b.closest('app-my-apps'));
      expect(buttons.length).toBeGreaterThan(3);
      expect(buttons.every((b) => b.disabled)).toBe(true);
      reply.release();
      await vi.waitFor(() => expect(el.querySelector('code.key')).not.toBeNull());
      await fixture.whenStable();
    });

    it('shows the signed-out page when the session ends during an action', async () => {
      const { text, click } = await render({ 'POST /account/totp/setup': fail(401, 'not_signed_in') });
      await click('Set up an authenticator app');
      expect(text()).toContain("You're not signed in here.");
    });

    it('shows a general error when an action fails without an explanation', async () => {
      const { el, click } = await render({ 'POST /account/authenticator/pair': offline });
      await click('Pair a phone');
      expect(el.querySelector('[role="alert"]')!.textContent).toBe('Something went wrong. Try again.');
    });

    it('clears the previous error when the next action starts', async () => {
      const { el, api, click } = await render({ 'POST /account/authenticator/pair': offline });
      await click('Pair a phone');
      api.on('POST /account/authenticator/pair', ok({ pairing_link: 'geethauth://pair?code=1' }));
      await click('Pair a phone');
      expect(el.querySelector('[role="alert"]')).toBeNull();
    });

    it('copies nothing, without failing, in a browser with no clipboard', async () => {
      const { el, click } = await render({ 'POST /account/authenticator/pair': ok({ pairing_link: 'geethauth://pair?code=1' }) });
      await click('Pair a phone');
      await expect(click('copy link')).resolves.toBeUndefined();
      expect(el.querySelector('svg[aria-label="Pairing QR code"]')).not.toBeNull();
    });
  });
});
