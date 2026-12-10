import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { DevicePage, deviceBrowser, formatCode, SCOPE_TEXT } from './device';
import { fail, fakeApi, held, offline, ok } from '../testing/fake-api';

const SIGNED_OUT = { user_code: 'BCDF-GHJK', client_name: 'Living-room TV', scope: ['openid', 'profile', 'offline_access'], expires_in: 540, signed_in: false };
const SIGNED_IN = { ...SIGNED_OUT, signed_in: true, user: { email: 'ada@example.com', name: 'Ada' }, step_up: false };

async function render(routes: Parameters<typeof fakeApi>[0] = {}, search = '') {
  const assign = vi.spyOn(deviceBrowser, 'assign').mockImplementation(() => undefined);
  const api = fakeApi(routes);
  history.replaceState(null, '', `/device${search}`);
  const fixture = TestBed.createComponent(DevicePage);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  return { fixture, el, api, assign, settle };
}

const h1 = (el: HTMLElement) => el.querySelector('h1')?.textContent?.trim();
const button = (el: HTMLElement, label: string) => [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === label);
const codeInput = (el: HTMLElement) => el.querySelector<HTMLInputElement>('#user-code')!;
function type(el: HTMLElement, value: string) {
  codeInput(el).value = value;
  codeInput(el).dispatchEvent(new Event('input'));
}
const submit = (el: HTMLElement) => el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
const alertText = (el: HTMLElement) => el.querySelector('[role="alert"]')?.textContent?.trim();

describe('formatCode', () => {
  it('upper-cases, keeps only code letters, and adds the hyphen after four', () => {
    expect(formatCode('bcdfghjk')).toBe('BCDF-GHJK');
    expect(formatCode('bcd')).toBe('BCD');
    expect(formatCode('BCDF')).toBe('BCDF');
    expect(formatCode('bcdfg')).toBe('BCDF-G');
    expect(formatCode(' bcdf - ghjk ')).toBe('BCDF-GHJK');
    expect(formatCode('BCDF-GHJK-LMNP')).toBe('BCDF-GHJK');
    expect(formatCode('aeiou0123')).toBe(''); // no vowels or digits in a code
  });
});

describe('SCOPE_TEXT', () => {
  it('explains every scope a device can ask for except the sign-in itself', () => {
    expect(Object.keys(SCOPE_TEXT).sort()).toEqual(['email', 'identity', 'offline_access', 'profile']);
  });
});

describe('DevicePage', () => {
  describe('entering the code', () => {
    it('asks for the code shown on the device', async () => {
      const { el, api } = await render();
      expect(h1(el)).toBe('Connect a device');
      expect(codeInput(el).placeholder).toBe('XXXX-XXXX');
      expect(api.requests).toEqual([]);
    });

    it('formats the code while it is typed, in any case', async () => {
      const { el } = await render();
      type(el, 'bcdfg');
      expect(codeInput(el).value).toBe('BCDF-G');
    });

    it('needs all eight letters before asking the server', async () => {
      const { el, api, fixture } = await render();
      type(el, 'bcdf');
      submit(el);
      await fixture.whenStable();
      expect(alertText(el)).toBe('Enter all eight letters of the code.');
      expect(api.requests).toEqual([]);
    });

    it('looks the code up and shows which app is asking, with the code to compare', async () => {
      const lookup = held(ok(SIGNED_OUT));
      const { el, api, settle } = await render({ 'POST /device/lookup': lookup.route });
      type(el, 'bcdf ghjk');
      submit(el);
      await settle();
      expect(el.querySelector('[role="status"]')!.textContent).toBe('Checking the code…');
      lookup.release();
      await vi.waitFor(() => expect(h1(el)).toBe('Living-room TV on a TV or CLI wants to sign in'));
      expect(api.sent('POST /device/lookup')[0]!.body).toEqual({ user_code: 'BCDF-GHJK' });
      expect(el.querySelector('.device-code')!.textContent!.trim()).toBe('BCDF-GHJK');
      expect([...el.querySelectorAll('.scopes li')].map((li) => li.textContent!.trim())).toEqual(['See your name', 'Stay signed in until you sign out']);
    });

    it('says when the code is wrong, and keeps the form', async () => {
      const { el, settle } = await render({ 'POST /device/lookup': fail(400, 'invalid_code', { error_description: 'x' }) });
      type(el, 'bcdfghjk');
      submit(el);
      await settle();
      await vi.waitFor(() => expect(alertText(el)).toBe("That code isn't valid or has expired. Check the code on your device and try again."));
      expect(h1(el)).toBe('Connect a device');
      expect(codeInput(el).value).toBe('BCDF-GHJK');
    });

    it('says when there were too many wrong codes', async () => {
      const { el, settle } = await render({ 'POST /device/lookup': fail(429, 'too_many_attempts') });
      type(el, 'bcdfghjk');
      submit(el);
      await settle();
      await vi.waitFor(() => expect(alertText(el)).toBe('Too many wrong codes. Wait a few minutes, then try again.'));
    });

    it('says when the network is down', async () => {
      const { el, settle } = await render({ 'POST /device/lookup': offline });
      type(el, 'bcdfghjk');
      submit(el);
      await settle();
      await vi.waitFor(() => expect(alertText(el)).toBe("Can't reach geeth.world. Check your connection and try again."));
    });
  });

  describe('from a link with the code', () => {
    it('looks the code up at once, but still waits for the person to approve', async () => {
      const { el, api } = await render({ 'POST /device/lookup': ok(SIGNED_IN) }, '?user_code=bcdf-ghjk');
      await vi.waitFor(() => expect(h1(el)).toBe('Living-room TV on a TV or CLI wants to sign in'));
      expect(api.sent('POST /device/lookup')[0]!.body).toEqual({ user_code: 'BCDF-GHJK' });
      expect(api.sent('POST /device/approve')).toEqual([]);
    });

    it('ignores a link with a malformed code', async () => {
      const { el, api } = await render({}, '?user_code=nope');
      expect(h1(el)).toBe('Connect a device');
      expect(api.requests).toEqual([]);
    });
  });

  describe('signing in first', () => {
    it('sends someone without a session to sign in, coming back here', async () => {
      const { el, api, assign, settle } = await render({
        'POST /device/lookup': ok(SIGNED_OUT),
        'POST /device/signin': ok({ redirect_to: 'https://geeth.world/?tx=t1' }),
      }, '?user_code=BCDFGHJK');
      await vi.waitFor(() => expect(button(el, 'Sign in to continue')).toBeDefined());
      expect(button(el, 'Approve')).toBeUndefined();
      expect(button(el, 'Deny')).toBeUndefined();
      button(el, 'Sign in to continue')!.click();
      await settle();
      await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('https://geeth.world/?tx=t1'));
      expect(api.sent('POST /device/signin')[0]!.body).toEqual({ user_code: 'BCDF-GHJK' });
    });

    it('asks for a stronger sign-in when the app needs one, and still lets the person deny', async () => {
      const { el } = await render({ 'POST /device/lookup': ok({ ...SIGNED_IN, step_up: true }) }, '?user_code=BCDFGHJK');
      await vi.waitFor(() => expect(button(el, 'Sign in again to continue')).toBeDefined());
      expect(el.textContent).toContain('needs a stronger sign-in');
      expect(button(el, 'Deny')).toBeDefined();
      expect(button(el, 'Approve')).toBeUndefined();
    });

    it('never follows a sign-in link that is not http(s)', async () => {
      const { el, assign, settle } = await render({
        'POST /device/lookup': ok(SIGNED_OUT),
        'POST /device/signin': ok({ redirect_to: 'javascript:alert(1)' }),
      }, '?user_code=BCDFGHJK');
      await vi.waitFor(() => expect(button(el, 'Sign in to continue')).toBeDefined());
      button(el, 'Sign in to continue')!.click();
      await settle();
      await vi.waitFor(() => expect(alertText(el)).toBe('Something went wrong. Try again.'));
      expect(assign).not.toHaveBeenCalled();
    });
  });

  describe('approving or denying', () => {
    async function confirming(routes: Parameters<typeof fakeApi>[0] = {}) {
      const page = await render({ 'POST /device/lookup': ok(SIGNED_IN), ...routes }, '?user_code=BCDFGHJK');
      await vi.waitFor(() => expect(button(page.el, 'Approve')).toBeDefined());
      return page;
    }

    it('shows who is signing in', async () => {
      const { el } = await confirming();
      expect(el.querySelector('.who')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('Signing in as ada@example.com');
    });

    it('approves, then tells the person to go back to the device', async () => {
      const { el, api, settle } = await confirming({ 'POST /device/approve': ok({ status: 'approved', client_name: 'Living-room TV' }) });
      button(el, 'Approve')!.click();
      await settle();
      await vi.waitFor(() => expect(h1(el)).toBe("You're signed in on your device"));
      expect(api.sent('POST /device/approve')[0]!.body).toEqual({ user_code: 'BCDF-GHJK' });
    });

    it('denies, and offers to enter another code', async () => {
      const { el, api, settle } = await confirming({ 'POST /device/deny': ok({ status: 'denied' }) });
      button(el, 'Deny')!.click();
      await settle();
      await vi.waitFor(() => expect(h1(el)).toBe('Request denied'));
      expect(api.sent('POST /device/deny')).toHaveLength(1);
      button(el, 'Enter another code')!.click();
      await settle();
      expect(h1(el)).toBe('Connect a device');
      expect(location.search).toBe('');
    });

    it('explains when the account may not use the app', async () => {
      const { el, settle } = await confirming({
        'POST /device/approve': fail(403, 'access_denied', { error_description: "You don't have access to Living-room TV. Ask an administrator for access." }),
      });
      button(el, 'Approve')!.click();
      await settle();
      await vi.waitFor(() => expect(h1(el)).toBe("You can't use Living-room TV"));
      expect(el.textContent).toContain('Ask an administrator for access.');
    });

    it('offers a stronger sign-in when the server asks for one', async () => {
      const { el, settle } = await confirming({
        'POST /device/approve': fail(403, 'step_up_required', { error_description: 'Living-room TV needs a stronger sign-in. Sign in again to approve it.' }),
      });
      button(el, 'Approve')!.click();
      await settle();
      await vi.waitFor(() => expect(button(el, 'Sign in again to continue')).toBeDefined());
      expect(alertText(el)).toBe('Living-room TV needs a stronger sign-in. Sign in again to approve it.');
    });

    it('offers to sign in when the session ended meanwhile', async () => {
      const { el, settle } = await confirming({ 'POST /device/approve': fail(401, 'not_signed_in', { error_description: 'Sign in to continue.' }) });
      button(el, 'Approve')!.click();
      await settle();
      await vi.waitFor(() => expect(button(el, 'Sign in to continue')).toBeDefined());
    });

    it('goes back to the code form when the code expired meanwhile', async () => {
      const { el, settle } = await confirming({ 'POST /device/approve': fail(400, 'invalid_code') });
      button(el, 'Approve')!.click();
      await settle();
      await vi.waitFor(() => expect(h1(el)).toBe('Connect a device'));
      expect(alertText(el)).toContain("That code isn't valid or has expired.");
    });

    it('disables both buttons while answering', async () => {
      const approve = held(ok({ status: 'approved' }));
      const { el, settle } = await confirming({ 'POST /device/approve': approve.route });
      button(el, 'Approve')!.click();
      await settle();
      expect(button(el, 'Approving…')!.disabled).toBe(true);
      expect(button(el, 'Deny')!.disabled).toBe(true);
      approve.release();
      await vi.waitFor(() => expect(h1(el)).toBe("You're signed in on your device"));
    });
  });
});
