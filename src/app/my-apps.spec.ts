import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { MyApps } from './my-apps';
import { fail, fakeApi, held, offline, ok } from '../testing/fake-api';

const APPS = [
  { id: 'art', name: 'Art Studio', launch_url: 'https://art.example.com/auth/login?iss=https%3A%2F%2Fapi.geeth.world' },
  { id: 'books', name: 'Books', launch_url: 'http://localhost:5001/auth/login' },
];

async function render(routes: Parameters<typeof fakeApi>[0], tenant = 'acme') {
  const api = fakeApi(routes);
  const fixture = TestBed.createComponent(MyApps);
  fixture.componentRef.setInput('tenant', tenant);
  fixture.detectChanges();
  await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, api, text: () => el.textContent!.replace(/\s+/g, ' ').trim() };
}

describe('MyApps', () => {
  it('lists each app as a link that opens its sign-in in a new tab', async () => {
    const { el, api } = await render({ 'GET /account/apps': ok({ apps: APPS }) });
    expect(api.requests[0]!.path).toBe('/account/apps?tenant=acme');
    const links = [...el.querySelectorAll<HTMLAnchorElement>('a.app-tile')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual([APPS[0]!.launch_url, APPS[1]!.launch_url]);
    for (const a of links) {
      expect(a.target).toBe('_blank');
      expect(a.rel).toBe('noopener');
    }
    expect(links[0]!.getAttribute('aria-label')).toBe('Open Art Studio (opens in a new tab)');
  });

  it('shows the initials, the name and the host of each app', async () => {
    const { el } = await render({ 'GET /account/apps': ok({ apps: APPS }) });
    const tiles = [...el.querySelectorAll('a.app-tile')].map((a) =>
      [...a.querySelectorAll('.app-mark, strong, .meta')].map((part) => part.textContent!.trim()));
    expect(tiles).toEqual([['AS', 'Art Studio', 'art.example.com'], ['B', 'Books', 'localhost:5001']]);
  });

  it('never puts an unsafe link in the page', async () => {
    const { el } = await render({ 'GET /account/apps': ok({ apps: [{ id: 'x', name: 'Bad', launch_url: 'javascript:alert(1)' }] }) });
    expect(el.querySelector('a')).toBeNull();
    expect(el.textContent).toContain('No apps to open yet');
  });

  it('explains when there are no apps to open', async () => {
    const { el, text } = await render({ 'GET /account/apps': ok({ apps: [] }) });
    expect(el.querySelector('.apps-empty')).not.toBeNull();
    expect(text()).toContain('No apps to open yet');
    expect(text()).toContain('Apps appear here when an administrator gives you access to them and sets up a link to open them.');
  });

  it('shows placeholders while the apps load', async () => {
    const reply = held(ok({ apps: APPS }));
    const { fixture, el } = await render({ 'GET /account/apps': reply.route });
    expect(el.querySelectorAll('.skeleton')).toHaveLength(3);
    reply.release();
    await vi.waitFor(() => expect(el.querySelectorAll('a.app-tile')).toHaveLength(2));
    await fixture.whenStable();
  });

  it('says quietly when the apps cannot be loaded, without an alert', async () => {
    for (const route of [offline, fail(500, 'server_error')]) {
      const { el, text } = await render({ 'GET /account/apps': route });
      expect(text()).toContain("Your apps couldn't be loaded right now.");
      expect(el.querySelector('[role="alert"]')).toBeNull();
    }
  });

  it('reads the apps again when the tenant changes', async () => {
    const { fixture, api } = await render({ 'GET /account/apps': ok({ apps: [] }) });
    fixture.componentRef.setInput('tenant', 'other co');
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    expect(api.requests.map((r) => r.path)).toEqual(['/account/apps?tenant=acme', '/account/apps?tenant=other%20co']);
  });
});
