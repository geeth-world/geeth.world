import { mergeApplicationConfig } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import type { BootstrapContext } from '@angular/platform-browser';
import { provideServerRendering, RenderMode, withRoutes } from '@angular/ssr';

import { App } from './app/app.ts';
import { CONFIG } from './app/config.ts';
import { DOCS } from './app/docs/made/index.ts';
import { PRODUCT_IDS } from './app/products.ts';
import { POSTS } from './app/blog/made/index.ts';

const pagesOf = (area: string) => Object.keys(DOCS).filter((path) => path.startsWith(`${area}/`)).map((path) => ({ page: path.slice(area.length + 1) }));

// Every page is made once, when the website is built. No server runs behind it.
const server = provideServerRendering(
  withRoutes([
    { path: 'blog/:slug', renderMode: RenderMode.Prerender, getPrerenderParams: async () => POSTS.map((post) => ({ slug: post.slug })) },
    { path: 'products/:id', renderMode: RenderMode.Prerender, getPrerenderParams: async () => PRODUCT_IDS.map((id) => ({ id })) },
    { path: 'guides/:page', renderMode: RenderMode.Prerender, getPrerenderParams: async () => pagesOf('guides') },
    { path: 'trust/:page', renderMode: RenderMode.Prerender, getPrerenderParams: async () => pagesOf('trust') },
    { path: '**', renderMode: RenderMode.Prerender },
  ]),
);
const config = mergeApplicationConfig(CONFIG, { providers: [server] });

export default (context: BootstrapContext) => bootstrapApplication(App, config, context);
