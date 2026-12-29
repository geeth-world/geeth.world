import type { ApplicationConfig } from '@angular/core';
import { provideClientHydration } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import type { ResolveFn, Routes, UrlSegment } from '@angular/router';

import type { Doc } from './doc.ts';
import { DOCS } from './docs/made/index.ts';
import { PRODUCT_IDS } from './products.ts';

/** The page of the docs at this address: guides, guides/permissions, trust, trust/compliance. */
const pathOf = (url: string): string => url.split(/[?#]/)[0]!.replace(/^\/+|\/+$/g, '');
const isProduct = (_: unknown, parts: UrlSegment[]) => PRODUCT_IDS.includes(parts[1]?.path ?? '');
const path: ResolveFn<string> = (_, state) => pathOf(state.url);
const doc: ResolveFn<Doc> = async (_, state) => (await DOCS[pathOf(state.url)]!()).default;
const isDoc = (_: unknown, parts: UrlSegment[]) => parts.map((part) => part.path).join('/') in DOCS;
const page = async () => (await import('./pages/doc.ts')).DocPage;
const info = async () => await import('./pages/info.ts');

export const ROUTES: Routes = [
  { path: '', pathMatch: 'full', loadComponent: async () => (await import('./pages/home.ts')).Home },
  { path: 'products', pathMatch: 'full', loadComponent: async () => (await import('./pages/products.ts')).Products },
  { path: 'products/:id', canMatch: [isProduct], loadComponent: async () => (await import('./pages/products.ts')).ProductPage },
  { path: 'features', loadComponent: async () => (await import('./pages/features.ts')).Features },
  { path: 'pricing', loadComponent: async () => (await info()).Pricing },
  { path: 'security', loadComponent: async () => (await info()).Security },
  { path: 'contact', loadComponent: async () => (await info()).Contact },
  { path: 'guides', pathMatch: 'full', loadComponent: page, resolve: { doc, path } },
  { path: 'guides/:page', canMatch: [isDoc], loadComponent: page, resolve: { doc, path } },
  { path: 'trust', pathMatch: 'full', loadComponent: page, resolve: { doc, path } },
  { path: 'trust/:page', canMatch: [isDoc], loadComponent: page, resolve: { doc, path } },
  { path: 'docs', pathMatch: 'full', redirectTo: 'guides' },
  { path: '404', loadComponent: async () => (await info()).Missing },
  { path: '**', loadComponent: async () => (await info()).Missing },
];

export const CONFIG: ApplicationConfig = {
  providers: [
    provideRouter(
      ROUTES,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' }),
    ),
    provideClientHydration(),
  ],
};
