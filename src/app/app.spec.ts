import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { App, PATH } from './app';
import { NOT_FOUND, ROUTES, resolveRoute } from './routes';
import { LINKS, SITE } from './site';

function render(path: string) {
  TestBed.configureTestingModule({ providers: [{ provide: PATH, useValue: path }] });
  const fixture = TestBed.createComponent(App);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const hrefs = () => [...el.querySelectorAll('a')].map((a) => a.getAttribute('href'));
  return { el, hrefs };
}

const description = () => document.head.querySelector('meta[name="description"]')?.getAttribute('content');

describe('routes', () => {
  it('resolves each page, with or without a trailing slash, and everything else to the 404 page', () => {
    expect(ROUTES.map((r) => r.path)).toEqual(['/', '/features', '/pricing', '/security', '/contact']);
    for (const r of ROUTES) expect(resolveRoute(r.path)).toBe(r);
    expect(resolveRoute('/features/').id).toBe('features');
    expect(resolveRoute('/nope')).toBe(NOT_FOUND);
    expect(resolveRoute('/features/x')).toBe(NOT_FOUND);
  });

  it('gives every page its own title and description', () => {
    const all = [...ROUTES, NOT_FOUND];
    expect(new Set(all.map((r) => r.title)).size).toBe(all.length);
    expect(new Set(all.map((r) => r.description)).size).toBe(all.length);
    for (const r of all) expect(r.description.length).toBeGreaterThan(30);
  });
});

describe('App', () => {
  for (const route of [...ROUTES, NOT_FOUND]) {
    const path = route.id === 'not-found' ? '/missing' : route.path;
    it(`${path}: sets its title and description and has one h1 inside the landmarks`, () => {
      const { el } = render(path);
      expect(document.title).toBe(route.title);
      expect(description()).toBe(route.description);
      expect(el.querySelectorAll('h1').length).toBe(1);
      expect(el.querySelector('header nav[aria-label="Main"]')).not.toBeNull();
      expect(el.querySelector('main#main h1')).not.toBeNull();
      expect(el.querySelector('footer')?.textContent).toContain(`© ${new Date().getFullYear()} Geeth LLC`);
    });
  }

  it('marks only the current page in the nav and noindexes only the 404 page', () => {
    const { el } = render('/pricing');
    const current = [...el.querySelectorAll('nav[aria-label="Main"] a[aria-current="page"]')].map((a) => a.textContent);
    expect(current).toEqual(['Pricing']);
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
    TestBed.resetTestingModule();
    render('/missing');
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');
  });

  it('home links to the console and the docs', () => {
    const { el, hrefs } = render('/');
    const text = (href: string) => el.querySelector(`main a[href="${href}"]`)?.textContent?.trim();
    expect(text(LINKS.console)).toBe('Get started free');
    expect(text(LINKS.docs)).toBe('Read the docs');
    expect(hrefs()).toContain('/features');
  });

  it('pricing shows the real free limits and invents no price', () => {
    const { el } = render('/pricing');
    const text = el.querySelector('main')!.textContent!;
    expect(text).toContain('Up to 3 projects');
    expect(text).toContain('Up to 10 apps in each project');
    expect(text).toContain('Up to 1,000 monthly active users');
    expect(text).not.toMatch(/[$€£]\s?\d/);
    expect(text).toContain('Contact us');
  });

  it('security says the SOC 2 audit is in preparation and claims no certification', () => {
    const { el, hrefs } = render('/security');
    const text = el.querySelector('main')!.textContent!;
    expect(text).toContain('SOC 2 audit in preparation');
    expect(text).toContain('does not hold a SOC 2 report');
    expect(hrefs()).toEqual(expect.arrayContaining([LINKS.compliance, LINKS.soc2, LINKS.trust]));
  });

  it('contact is a mailto link', () => {
    const { hrefs } = render('/contact');
    expect(hrefs()).toContain(`mailto:${SITE.contactEmail}`);
  });

  it('loads nothing from other sites: every link is local, to geeth.world or mailto', () => {
    for (const path of [...ROUTES.map((r) => r.path), '/missing']) {
      TestBed.resetTestingModule();
      const { el, hrefs } = render(path);
      for (const href of hrefs()) {
        expect(href, path).toMatch(/^(\/|#|mailto:|https:\/\/(admin|guru)\.geeth\.world(\/|$))/);
      }
      expect(el.querySelectorAll('script, img, iframe, link[rel="stylesheet"]').length).toBe(0);
    }
  });
});
