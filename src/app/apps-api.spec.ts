import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  appInitials, appsPath, favouriteError, myApps, noteOpened, safeLaunchUrl, safeSignOutPage, setFavourite, signOutOfApps,
} from './apps-api';
import { LoginError } from './login-api';
import { API_ORIGIN, fail, fakeApi, held, offline, ok } from '../testing/fake-api';

describe('safeLaunchUrl', () => {
  it('accepts https and http links', () => {
    expect(safeLaunchUrl('https://books.example.com/auth/login?iss=x')?.host).toBe('books.example.com');
    expect(safeLaunchUrl('http://localhost:5001/auth/login')?.host).toBe('localhost:5001');
  });

  it('drops anything a browser would run or that is not a URL', () => {
    for (const bad of ['javascript:alert(1)', 'data:text/html,hi', 'ftp://files.example', 'not a url', '', null, 7, undefined]) {
      expect(safeLaunchUrl(bad), String(bad)).toBeNull();
    }
  });
});

describe('appInitials', () => {
  it('takes the first letters of the first two words', () => {
    expect(appInitials('Art Studio')).toBe('AS');
    expect(appInitials('books')).toBe('B');
    expect(appInitials('payroll-eu web app')).toBe('PE');
    expect(appInitials('   ')).toBe('?');
  });
});

describe('appsPath', () => {
  it('sends only the tenant for the first page of all apps', () => {
    expect(appsPath('art studio')).toBe('/account/apps?tenant=art%20studio');
    expect(appsPath('acme', { q: '   ', filter: 'all', after: null })).toBe('/account/apps?tenant=acme');
  });

  it('adds the search, the filter, the cursor and the page size when given', () => {
    expect(appsPath('acme', { q: ' wiki & crm ', filter: 'favourites', after: 'c1', limit: 24 }))
      .toBe('/account/apps?tenant=acme&q=wiki%20%26%20crm&filter=favourites&after=c1&limit=24');
    expect(appsPath('acme', { q: 'a+b', filter: 'recent' })).toBe('/account/apps?tenant=acme&q=a%2Bb&filter=recent');
  });

  it('caps the search text at 100 characters', () => {
    expect(new URL(appsPath('acme', { q: 'x'.repeat(300) }), API_ORIGIN).searchParams.get('q')).toHaveLength(100);
  });
});

describe('myApps', () => {
  it('asks for the apps of the tenant with the session cookie', async () => {
    const api = fakeApi({ 'GET /account/apps': ok({ apps: [], next: null }) });
    expect(await myApps('art studio')).toEqual({ apps: [], next: null });
    expect(api.requests[0]!.path).toBe('/account/apps?tenant=art%20studio');
    expect(api.requests[0]!.init.credentials).toBe('include');
  });

  it('returns each app with its kind, link, host, favourite and last use, leaving out malformed ones', async () => {
    fakeApi({
      'GET /account/apps': ok({
        apps: [
          { id: 'crm', name: ' Example CRM ', kind: 'oidc', launch_url: 'https://crm.example.com/auth/login?iss=x', favourite: true, last_used_at: '2026-12-01T10:00:00Z' },
          { id: 'wiki', name: 'Example Wiki', kind: 'saml', launch_url: 'https://sso.example.test/saml/launch?app=wiki', favourite: false, last_used_at: null },
          { id: 'odd', name: 'Odd', kind: 'weird', launch_url: 'https://odd.example', favourite: 'yes', last_used_at: 'not a date' },
          { id: 'evil', name: 'Evil', launch_url: 'javascript:alert(1)' },
          { id: 'nameless', name: '', launch_url: 'https://x.example' },
          { name: 'No id', launch_url: 'https://y.example' },
          'junk',
        ],
        next: 'cursor-2',
      }),
    });
    expect(await myApps('acme')).toEqual({
      apps: [
        { id: 'crm', name: 'Example CRM', kind: 'oidc', launchUrl: 'https://crm.example.com/auth/login?iss=x', host: 'crm.example.com', favourite: true, lastUsedAt: '2026-12-01T10:00:00Z' },
        { id: 'wiki', name: 'Example Wiki', kind: 'saml', launchUrl: 'https://sso.example.test/saml/launch?app=wiki', host: 'sso.example.test', favourite: false, lastUsedAt: null },
        { id: 'odd', name: 'Odd', kind: 'oidc', launchUrl: 'https://odd.example/', host: 'odd.example', favourite: false, lastUsedAt: null },
      ],
      next: 'cursor-2',
    });
  });

  it('treats a missing list or cursor as no apps and no more pages', async () => {
    fakeApi({ 'GET /account/apps': ok({ next: 7 }) });
    expect(await myApps('acme')).toEqual({ apps: [], next: null });
  });

  it('passes a lost session on as not_signed_in', async () => {
    fakeApi({ 'GET /account/apps': fail(401, 'not_signed_in') });
    const err = await myApps('acme').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LoginError);
    expect((err as LoginError).code).toBe('not_signed_in');
  });
});

describe('setFavourite', () => {
  it('posts the tenant, the app and the wish, and returns what was stored', async () => {
    const api = fakeApi({ 'POST /account/apps/favourite': ok({ favourite: true }) });
    expect(await setFavourite('acme', 'crm', true)).toBe(true);
    expect(api.sent('POST /account/apps/favourite')[0]!.body).toEqual({ tenant: 'acme', app: 'crm', favourite: true });
  });

  it('assumes the wish when the answer says nothing', async () => {
    fakeApi({ 'POST /account/apps/favourite': ok({}) });
    expect(await setFavourite('acme', 'crm', false)).toBe(false);
  });
});

describe('favouriteError', () => {
  it("uses the server's explanation, then a plain one for too many favourites", () => {
    expect(favouriteError(new LoginError('unknown', 'You can keep up to 100 favourites.', { error: 'too_many_favourites' })))
      .toBe('You can keep up to 100 favourites.');
    expect(favouriteError(new LoginError('unknown', undefined, { error: 'too_many_favourites' })))
      .toBe('You have the most favourites allowed. Remove one to add another.');
    expect(favouriteError(new LoginError('network'))).toContain("Couldn't reach the server");
    expect(favouriteError(new Error('x'))).toBe("Your favourite couldn't be saved. Try again.");
  });
});

describe('noteOpened', () => {
  afterEach(() => vi.useRealTimers());

  it('tells the server which app was opened', async () => {
    const api = fakeApi({ 'POST /account/apps/opened': ok({ ok: true }) });
    await noteOpened('acme', 'crm');
    expect(api.sent('POST /account/apps/opened')[0]!.body).toEqual({ tenant: 'acme', app: 'crm' });
  });

  it('never fails, even offline or refused', async () => {
    fakeApi({ 'POST /account/apps/opened': offline });
    await expect(noteOpened('acme', 'crm')).resolves.toBeUndefined();
    fakeApi({ 'POST /account/apps/opened': fail(500, 'server_error') });
    await expect(noteOpened('acme', 'crm')).resolves.toBeUndefined();
  });

  it('stops waiting for a slow server after a short while', async () => {
    vi.useFakeTimers();
    const reply = held(ok());
    fakeApi({ 'POST /account/apps/opened': reply.route });
    let done = false;
    const waiting = noteOpened('acme', 'crm', 300).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(299);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await waiting;
    expect(done).toBe(true);
    reply.release();
  });
});

describe('safeSignOutPage', () => {
  it("accepts only pages of the auth server's own origin", () => {
    expect(safeSignOutPage(`${API_ORIGIN}/logout/apps?plan=abc`)).toBe(`${API_ORIGIN}/logout/apps?plan=abc`);
    for (const bad of ['https://evil.example/logout/apps', 'javascript:alert(1)', `${API_ORIGIN.replace('http:', 'https:')}/x`, '', null, 5]) {
      expect(safeSignOutPage(bad), String(bad)).toBeNull();
    }
  });
});

describe('signOutOfApps', () => {
  it('ends the session for the tenant and returns the sign-out page to open', async () => {
    const api = fakeApi({ 'POST /account/sign-out': ok({ signed_out: true, next: `${API_ORIGIN}/logout/apps?plan=p1` }) });
    expect(await signOutOfApps('acme')).toBe(`${API_ORIGIN}/logout/apps?plan=p1`);
    expect(api.sent('POST /account/sign-out')[0]!.body).toEqual({ tenant: 'acme' });
  });

  it('returns null when no app needs the browser, or when the page is elsewhere', async () => {
    fakeApi({ 'POST /account/sign-out': [ok({ signed_out: true, next: null }), ok({ signed_out: true, next: 'https://evil.example/x' })] });
    expect(await signOutOfApps('acme')).toBeNull();
    expect(await signOutOfApps('acme')).toBeNull();
  });
});
