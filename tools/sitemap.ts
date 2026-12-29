// Writes sitemap.xml for search engines from the finished website: one address per prerendered page.
// Part of `npm run build`. The addresses are on https://geeth.world (SITE.url), wherever the files are served.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';

import { SITE } from '../src/app/site.ts';

const site = join(import.meta.dirname, '..', 'dist', 'website', 'browser');
const today = new Date().toISOString().slice(0, 10);

const paths = readdirSync(site, { recursive: true, encoding: 'utf8' })
  .filter((file) => file === 'index.html' || file.endsWith(`${sep}index.html`))
  // Leave out pages that only send people on (such as /docs to /guides).
  .filter((file) => !/http-equiv="refresh"/i.test(readFileSync(join(site, file), 'utf8')))
  .map((file) => `/${file.slice(0, -'index.html'.length).split(sep).join('/')}`.replace(/\/$/, '') || '/')
  .filter((path) => path !== '/404')
  .sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));

const priority = (path: string): string => (path === '/' ? '1.0' : path.split('/').length === 2 ? '0.8' : path.startsWith('/products/') ? '0.8' : '0.6');
const entries = paths.map((path) => `  <url><loc>${SITE.url}${path}</loc><lastmod>${today}</lastmod><priority>${priority(path)}</priority></url>`);
writeFileSync(join(site, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`);
console.log(`sitemap.xml: ${paths.length} pages`);
