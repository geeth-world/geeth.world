import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MyApps, SEARCH_DELAY_MS } from './my-apps';
import { fail, fakeApi, held, offline, ok } from '../testing/fake-api';

const APPS = [
  { id: 'art', name: 'Art Studio', kind: 'oidc', launch_url: 'https://art.example.com/auth/login?iss=https%3A%2F%2Fapi.geeth.world', favourite: false, last_used_at: null },
  { id: 'books', name: 'Books', kind: 'oidc', launch_url: 'http://localhost:5001/auth/login', favourite: true, last_used_at: null },
];

const settle = async (fixture: { whenStable(): Promise<unknown> }) => {
  await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
};

async function render(routes: Parameters<typeof fakeApi>[0], tenant = 'acme') {
  const api = fakeApi(routes);
  const fixture = TestBed.createComponent(MyApps);
  fixture.componentRef.setInput('tenant', tenant);
  fixture.detectChanges();
  await settle(fixture);
  const el = fixture.nativeElement as HTMLElement;
  return {
    fixture, el, api,
    text: () => el.textContent!.replace(/\s+/g, ' ').trim(),
    tiles: () => [...el.querySelectorAll<HTMLAnchorElement>('a.app-tile')],
    async click(target: Element) {
      (target as HTMLElement).click();
      await settle(fixture);
    },
  };
}

const filterButton = (el: HTMLElement, label: string) =>
  [...el.querySelectorAll<HTMLButtonElement>('.filters button')].find((b) => b.textContent!.trim() === label)!;
const star = (el: HTMLElement, i: number) => el.querySelectorAll<HTMLButtonElement>('button.fav')[i]!;

describe('MyApps', () => {
  afterEach(() => vi.useRealTimers());

  it('lists each app as a link that opens its sign-in in a new tab', async () => {
    const { api, tiles } = await render({ 'GET /account/apps': ok({ apps: APPS, next: null }) });
    expect(api.requests[0]!.path).toBe('/account/apps?tenant=acme');
    const links = tiles();
    expect(links.map((a) => a.getAttribute('href'))).toEqual([APPS[0]!.launch_url, APPS[1]!.launch_url]);
    for (const a of links) {
      expect(a.target).toBe('_blank');
      expect(a.rel).toBe('noopener');
    }
    expect(links[0]!.getAttribute('aria-label')).toBe('Open Art Studio (opens in a new tab)');
  });

  it('shows the initials, the name and the host of each app', async () => {
    const { tiles } = await render({ 'GET /account/apps': ok({ apps: APPS }) });
    const parts = tiles().map((a) => [...a.querySelectorAll('.app-mark, strong, .meta')].map((part) => part.textContent!.trim()));
    expect(parts).toEqual([['AS', 'Art Studio', 'art.example.com'], ['B', 'Books', 'localhost:5001']]);
  });

  it('marks SAML apps and bookmarks quietly', async () => {
    const { el } = await render({
      'GET /account/apps': ok({ apps: [
        { id: 'w', name: 'Example Wiki', kind: 'saml', launch_url: 'https://sso.example.test/saml/launch?app=w' },
        { id: 'h', name: 'Example Handbook', kind: 'bookmark', launch_url: 'https://handbook.example.com/' },
        { id: 'c', name: 'Example CRM', kind: 'oidc', launch_url: 'https://crm.example.com/login' },
      ] }),
    });
    expect([...el.querySelectorAll('.kind')].map((k) => k.textContent)).toEqual(['SAML', 'Bookmark']);
    expect(el.querySelector('.app-mark.saml')).not.toBeNull();
    expect(el.querySelector('.app-mark.bookmark')).not.toBeNull();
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
    await settle(fixture);
    expect(api.requests.map((r) => r.path)).toEqual(['/account/apps?tenant=acme', '/account/apps?tenant=other%20co']);
  });

  describe('paging', () => {
    it('loads the next page with the cursor and adds it below, until there is no more', async () => {
      const { el, api, tiles, click, text } = await render({
        'GET /account/apps': [
          ok({ apps: [APPS[0]], next: 'c2' }),
          ok({ apps: [APPS[0], APPS[1]], next: null }),
        ],
      });
      expect(tiles()).toHaveLength(1);
      expect(text()).toContain('Show more');
      await click([...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Show more')!);
      expect(api.requests[1]!.path).toBe('/account/apps?tenant=acme&after=c2');
      // An app the server repeats is shown once.
      expect(tiles().map((a) => a.textContent!.includes('Books'))).toEqual([false, true]);
      expect(text()).not.toContain('Show more');
    });

    it('says so when the next page fails, keeping what is shown', async () => {
      const { el, tiles, click, text } = await render({ 'GET /account/apps': [ok({ apps: [APPS[0]], next: 'c2' }), fail(500, 'server_error')] });
      await click([...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Show more')!);
      expect(tiles()).toHaveLength(1);
      expect(text()).toContain("More apps couldn't be loaded.");
    });
  });

  describe('filters', () => {
    it('asks the server for favourites or recently used apps', async () => {
      const { el, api, click } = await render({ 'GET /account/apps': ok({ apps: [] }) });
      expect(filterButton(el, 'All').getAttribute('aria-pressed')).toBe('true');
      await click(filterButton(el, 'Favourites'));
      expect(filterButton(el, 'Favourites').getAttribute('aria-pressed')).toBe('true');
      await click(filterButton(el, 'Recently used'));
      expect(api.requests.map((r) => r.path)).toEqual([
        '/account/apps?tenant=acme', '/account/apps?tenant=acme&filter=favourites', '/account/apps?tenant=acme&filter=recent',
      ]);
    });

    it('explains empty favourites and recently used lists', async () => {
      const { el, click, text } = await render({ 'GET /account/apps': ok({ apps: [] }) });
      await click(filterButton(el, 'Favourites'));
      expect(text()).toContain('No favourites yet');
      expect(text()).toContain('Select the star on an app to keep it here');
      await click(filterButton(el, 'Recently used'));
      expect(text()).toContain('Nothing opened lately');
    });
  });

  describe('search', () => {
    it('asks the server once typing stops, and explains when nothing matches', async () => {
      const { fixture, el, api, text } = await render({ 'GET /account/apps': [ok({ apps: APPS }), ok({ apps: [] })] });
      vi.useFakeTimers();
      const box = el.querySelector<HTMLInputElement>('input[type="search"]')!;
      expect(box.getAttribute('aria-label')).toBe('Search apps');
      for (const value of ['w', 'wi', 'wiki']) {
        box.value = value;
        box.dispatchEvent(new Event('input'));
        await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS - 50);
      }
      expect(api.requests).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(60);
      await vi.runAllTimersAsync();
      await fixture.whenStable();
      expect(api.requests.map((r) => r.path)).toEqual(['/account/apps?tenant=acme', '/account/apps?tenant=acme&q=wiki']);
      expect(text()).toContain('No apps match "wiki"');
    });

    it('drops an older answer that arrives after a newer one', async () => {
      const slow = held(ok({ apps: [APPS[0]] }));
      const { fixture, el, click, tiles } = await render({ 'GET /account/apps': [ok({ apps: APPS }), slow.route, ok({ apps: [APPS[1]] })] });
      await click(filterButton(el, 'Favourites'));
      await click(filterButton(el, 'Recently used'));
      slow.release();
      await settle(fixture);
      expect(tiles().map((a) => a.querySelector('strong')!.textContent)).toEqual(['Books']);
    });
  });

  describe('favourites', () => {
    it('stars an app at once and saves it', async () => {
      const save = held(ok({ favourite: true }));
      const { fixture, el, api } = await render({ 'GET /account/apps': ok({ apps: APPS }), 'POST /account/apps/favourite': save.route });
      expect(star(el, 0).getAttribute('aria-label')).toBe('Add Art Studio to favourites');
      expect(star(el, 1).getAttribute('aria-pressed')).toBe('true');
      star(el, 0).click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(star(el, 0).getAttribute('aria-pressed')).toBe('true');
      expect(star(el, 0).disabled).toBe(true);
      save.release();
      await settle(fixture);
      expect(api.sent('POST /account/apps/favourite')[0]!.body).toEqual({ tenant: 'acme', app: 'art', favourite: true });
      expect(star(el, 0).getAttribute('aria-label')).toBe('Remove Art Studio from favourites');
      expect(star(el, 0).disabled).toBe(false);
    });

    it('puts the star back and says why when the server refuses', async () => {
      const { el, click, text } = await render({
        'GET /account/apps': ok({ apps: APPS }),
        'POST /account/apps/favourite': fail(409, 'too_many_favourites', { error_description: 'You can keep up to 100 favourites. Remove one first.' }),
      });
      await click(star(el, 0));
      expect(star(el, 0).getAttribute('aria-pressed')).toBe('false');
      expect(el.querySelector('[role="alert"]')!.textContent).toContain('You can keep up to 100 favourites. Remove one first.');
    });

    it('takes an unstarred app out of the favourites list', async () => {
      const { el, click, tiles } = await render({
        'GET /account/apps': [ok({ apps: APPS }), ok({ apps: [APPS[1]] })],
        'POST /account/apps/favourite': ok({ favourite: false }),
      });
      await click(filterButton(el, 'Favourites'));
      expect(tiles()).toHaveLength(1);
      await click(star(el, 0));
      expect(tiles()).toHaveLength(0);
      expect(el.textContent).toContain('No favourites yet');
    });
  });

  it('remembers an app for "Recently used" when it is opened', async () => {
    const { el, api } = await render({ 'GET /account/apps': ok({ apps: APPS }), 'POST /account/apps/opened': ok({ ok: true }) });
    const link = el.querySelector<HTMLAnchorElement>('a.app-tile')!;
    // The link opens a new tab on its own; the test only stops jsdom from trying to navigate.
    link.addEventListener('click', (e) => e.preventDefault());
    link.click();
    await vi.waitFor(() => expect(api.sent('POST /account/apps/opened')).toHaveLength(1));
    expect(api.sent('POST /account/apps/opened')[0]!.body).toEqual({ tenant: 'acme', app: 'art' });
  });
});
