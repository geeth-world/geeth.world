import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { App, browser } from './app';
import { LoginApi } from './login-api';
import { fakeApi, ok } from '../testing/fake-api';

/** "Keep me signed in for N days" on the sign-in page, when the app offers it. */

const BACK = 'https://art.example/callback?code=c1';

async function render(tx: Record<string, unknown>, routes: Parameters<typeof fakeApi>[0] = {}) {
  vi.spyOn(browser, 'assign').mockImplementation(() => undefined);
  const api = fakeApi({ 'GET /login/transaction': ok({ client_name: 'Art Studio', ...tx }), ...routes });
  history.replaceState(null, '', '/?tx=tx1');
  const fixture = TestBed.createComponent(App);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, api, box: () => el.querySelector<HTMLInputElement>('.keep-signed-in input') };
}

describe('Keep me signed in', () => {
  it('is not shown when the app does not offer it', async () => {
    const page = await render({ keep_signed_in: null });
    expect(page.box()).toBeNull();
    expect(page.el.textContent).not.toContain('Keep me signed in');
  });

  it('shows the app’s days, unticked, and says what each choice means', async () => {
    const page = await render({ keep_signed_in: { days: 30 } });
    expect(page.box()?.checked).toBe(false);
    expect(page.el.querySelector('.keep-signed-in')?.textContent).toContain('Keep me signed in for 30 days');
    expect(page.el.textContent).toContain("you're signed out when you close the browser");
    page.box()!.click();
    await page.fixture.whenStable();
    expect(page.el.textContent).toContain('On a shared computer, leave this off.');
  });

  it('sends the choice before the password, so the session it starts is the one chosen', async () => {
    const page = await render({ keep_signed_in: { days: 1 } }, {
      'POST /login/keep-signed-in': ok({}), 'POST /login/password': ok({ redirect_to: BACK }),
    });
    expect(page.el.querySelector('.keep-signed-in')?.textContent).toContain('for 1 day');
    page.box()!.click();
    await page.fixture.whenStable();
    page.el.querySelector<HTMLInputElement>('#email')!.value = 'ada@example.com';
    page.el.querySelector<HTMLInputElement>('#password')!.value = 'correct horse';
    [...page.el.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Sign in')!.click();
    await page.fixture.whenStable();
    const paths = page.api.requests.map((r) => `${r.method} ${r.path}`);
    expect(paths.indexOf('POST /login/keep-signed-in')).toBeLessThan(paths.indexOf('POST /login/password'));
    expect(page.api.sent('POST /login/keep-signed-in')[0]!.body).toEqual({ tx: 'tx1', keep: true });
  });
});

describe('LoginApi: keep signed in', () => {
  it('reads the days only when they make sense', async () => {
    for (const [value, days] of [[{ days: 14 }, 14], [{ days: 0 }, null], [{ days: 91 }, null], [{ days: '7' }, null], [null, null], [undefined, null]] as const) {
      fakeApi({ 'GET /login/transaction': ok({ client_name: 'A', keep_signed_in: value }) });
      expect((await TestBed.inject(LoginApi).transaction('tx1')).keepSignedInDays).toBe(days);
    }
  });
});
