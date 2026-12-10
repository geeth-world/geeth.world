import { describe, expect, it } from 'vitest';
import { appInitials, myApps, safeLaunchUrl } from './apps-api';
import { LoginError } from './login-api';
import { fail, fakeApi, ok } from '../testing/fake-api';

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

describe('myApps', () => {
  it('asks for the apps of the tenant with the session cookie', async () => {
    const api = fakeApi({ 'GET /account/apps': ok({ apps: [] }) });
    expect(await myApps('art studio')).toEqual([]);
    expect(api.requests[0]!.path).toBe('/account/apps?tenant=art%20studio');
    expect(api.requests[0]!.init.credentials).toBe('include');
  });

  it('returns each app with its launch link and host, leaving out malformed ones', async () => {
    fakeApi({
      'GET /account/apps': ok({
        apps: [
          { id: 'books', name: ' Books ', launch_url: 'https://books.example.com/auth/login?iss=https%3A%2F%2Fapi.geeth.world' },
          { id: 'evil', name: 'Evil', launch_url: 'javascript:alert(1)' },
          { id: 'nameless', name: '', launch_url: 'https://x.example' },
          { name: 'No id', launch_url: 'https://y.example' },
          'junk',
        ],
      }),
    });
    expect(await myApps('acme')).toEqual([
      { id: 'books', name: 'Books', launchUrl: 'https://books.example.com/auth/login?iss=https%3A%2F%2Fapi.geeth.world', host: 'books.example.com' },
    ]);
  });

  it('treats a missing list as no apps', async () => {
    fakeApi({ 'GET /account/apps': ok({}) });
    expect(await myApps('acme')).toEqual([]);
  });

  it('passes a lost session on as not_signed_in', async () => {
    fakeApi({ 'GET /account/apps': fail(401, 'not_signed_in') });
    const err = await myApps('acme').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LoginError);
    expect((err as LoginError).code).toBe('not_signed_in');
  });
});
