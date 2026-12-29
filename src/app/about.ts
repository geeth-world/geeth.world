import { DOCUMENT } from '@angular/common';
import { inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';

import { SITE } from './site.ts';

export const SUFFIX = ' · geeth.world';

/** The picture shown when a page is shared (public/og.png, 1200 × 630). */
const IMAGE = { url: `${SITE.url}/og.png`, width: '1200', height: '630', alt: 'geeth.world: one sign-in for every app your company runs' };

export interface AboutMore {
  /** Structured data (schema.org) for search engines, beside the site's own. */
  ld?: object[];
  /** "article" for guides, "website" for the rest. */
  type?: 'website' | 'article';
  /** Keep the page out of search engines (the 404 page). */
  hidden?: boolean;
}

/** The address of a page on geeth.world, without query or fragment. */
export const addressOf = (path: string): string => `${SITE.url}${path.split(/[?#]/)[0]!.replace(/\/+$/, '') || '/'}`;

/** Breadcrumbs for search results: [name, path] from the home page down. */
export const crumbs = (...steps: [string, string][]): object => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [['Home', '/'] as [string, string], ...steps].map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: addressOf(path) })),
});

/**
 * Returns a function that sets everything a page says about itself: the title and description, the tags that
 * social networks and chat apps read when it is shared, and structured data for search engines. Call it in a
 * constructor; the function it returns can be called later (for example in an effect).
 */
export function describer(): (title: string, description: string, more?: AboutMore) => void {
  const [heading, meta, page] = [inject(Title), inject(Meta), inject(DOCUMENT)];
  return (title, description, more = {}) => {
    heading.setTitle(title);
    const tags: [string, string, string][] = [
      ['name', 'description', description],
      ['property', 'og:title', title],
      ['property', 'og:description', description],
      ['property', 'og:type', more.type ?? 'website'],
      ['property', 'og:site_name', SITE.name],
      ['property', 'og:locale', 'en_US'],
      ['property', 'og:image', IMAGE.url],
      ['property', 'og:image:width', IMAGE.width],
      ['property', 'og:image:height', IMAGE.height],
      ['property', 'og:image:alt', IMAGE.alt],
      ['name', 'twitter:card', 'summary_large_image'],
      ['name', 'twitter:title', title],
      ['name', 'twitter:description', description],
      ['name', 'twitter:image', IMAGE.url],
    ];
    for (const [kind, name, content] of tags) meta.updateTag({ [kind]: name, content }, `${kind}="${name}"`);
    if (more.hidden) meta.updateTag({ name: 'robots', content: 'noindex' });
    else meta.removeTag('name="robots"');
    page.getElementById('gw-ld')?.remove();
    if (more.ld?.length) {
      const script = page.createElement('script');
      script.id = 'gw-ld';
      script.type = 'application/ld+json';
      script.textContent = JSON.stringify(more.ld.length === 1 ? more.ld[0] : more.ld).replace(/</g, '\\u003c');
      page.head.appendChild(script);
    }
  };
}

/** Sets the title, description and sharing tags of a page. Call it in the constructor of the page. */
export function about(title: string, description: string, more?: AboutMore): void {
  describer()(title, description, more);
}
