// Makes the finished website ready for GitHub Pages: BASE=/folder/ npm run online
// BASE is the folder in which it will be, or / for a domain of its own.

import { copyFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// SITE_DIR: the folder of finished pages (the workflow uses a copy of site/); the build's own output by default.
const site = process.env['SITE_DIR'] ? join(process.cwd(), process.env['SITE_DIR']) : join(import.meta.dirname, '..', 'dist', 'website', 'browser');
const base = process.env['BASE'] || '/';
if (!/^\/([\w.-]+\/)*$/.test(base)) throw new Error(`BASE has to begin and end with a slash: ${base}`);

const pages = readdirSync(site, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.html'));
for (const page of pages) {
  const html = readFileSync(join(site, page), 'utf8');
  const old = /<base href="([^"]*)"/.exec(html)?.[1];
  if (!old) {
    // A redirect route (such as /docs → /guides) is written as a small page without a base: point it into the folder.
    if (!/http-equiv="refresh"/.test(html)) throw new Error(`${page} has no base`);
    writeFileSync(join(site, page), html.replaceAll('url=/', `url=${base}`).replaceAll('href="/', `href="${base}`));
    continue;
  }
  // The addresses that Angular has written begin with the base. Those in the guides do not.
  writeFileSync(join(site, page), html.replaceAll(`href="${old}`, `href="${base}`));
}
// Until geeth.world points here, the website's own address (canonical links, sharing tags, the sitemap, the feed,
// llms.txt) is where it is served: SITE_URL, such as https://geeth-world.github.io/geeth.world.
// Pages gives http://<domain> while "Enforce HTTPS" is off: the website's own address is always https.
const home = (process.env['SITE_URL'] || '').replace(/^http:\/\//, 'https://').replace(/\/+$/, '');
if (home && home !== 'https://geeth.world') {
  const texts = readdirSync(site, { recursive: true, encoding: 'utf8' }).filter((file) => /\.(html|xml|txt)$/.test(file));
  for (const file of texts) writeFileSync(join(site, file), readFileSync(join(site, file), 'utf8').replaceAll('https://geeth.world', home));
  console.log(`addresses on ${home}`);
}
copyFileSync(join(site, '404', 'index.html'), join(site, '404.html'));
writeFileSync(join(site, '.nojekyll'), '');
console.log(`${pages.length} pages for ${base}`);
