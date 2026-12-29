// Writes llms.txt and llms-full.txt (https://llmstxt.org) into the finished website, so AI assistants and their
// search tools can read what geeth.world is without running the pages: a short map with links, and the full text
// of the products, every guide and every blog post. Part of `npm run build`, after the pages are made.

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { COMPANY, FAMILY } from '../src/app/family.ts';
import { PRODUCTS } from '../src/app/products.ts';
import { FREE_PLAN, SITE } from '../src/app/site.ts';

const root = join(import.meta.dirname, '..');
const site = join(root, 'dist', 'website', 'browser');
const guru = [join(root, '..', 'guru.geeth.world'), join(root, 'guru')].find((dir) => existsSync(join(dir, 'guides')));
if (!guru) throw new Error('guru is missing: put it beside this folder or in ./guru');

const url = (path: string) => `${SITE.url}${path}`;
const titleOf = (text: string) => /^# (.+)$/m.exec(text)?.[1]?.trim() ?? '';
const firstParagraph = (text: string) => text.replace(/\r/g, '').split('\n\n').map((part) => part.trim()).find((part) => part && !part.startsWith('#') && !part.startsWith('---')) ?? '';
const oneLine = (text: string) => text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*`]/g, '').replace(/\s+/g, ' ').trim();

const guides = ['guides', 'trust'].flatMap((area) =>
  readdirSync(join(guru, area)).filter((name) => name.endsWith('.md')).sort().map((name) => {
    const text = readFileSync(join(guru, area, name), 'utf8');
    const path = name === 'README.md' ? `/${area}` : `/${area}/${name.slice(0, -3)}`;
    return { area, path, title: titleOf(text), summary: oneLine(firstParagraph(text)).slice(0, 220), text };
  }),
);
const posts = existsSync(join(root, 'blog'))
  ? readdirSync(join(root, 'blog')).filter((name) => name.endsWith('.md')).sort().map((name) => {
      const text = readFileSync(join(root, 'blog', name), 'utf8').replace(/\r/g, '');
      const field = (key: string) => new RegExp(`^${key}:\\s*(.+)$`, 'm').exec(text)?.[1]?.trim() ?? '';
      return { path: `/blog/${name.slice(0, -3)}`, title: field('title'), date: field('date'), summary: field('description'), text: text.replace(/^---\n[\s\S]*?\n---\n/, '') };
    })
  : [];

const intro = `> geeth.world is single sign-on and access management for every app a company runs: hosted sign-in with passkeys and two-step verification, one sign-in across your own apps and SaaS tools (OpenID Connect, OAuth 2.1, SAML 2.0), roles, permissions and licences, apps that start only with a key from the console and can be stopped remotely, shared links that can be revoked, email and payments for your apps, SCIM provisioning, security scans and reports.

geeth.world is made by ${COMPANY.brand} (${COMPANY.legalName}), founded in ${COMPANY.founded} in ${COMPANY.city}, Wisconsin, USA. The free plan includes ${FREE_PLAN.projects} projects, ${FREE_PLAN.appsPerProject} apps per project and ${FREE_PLAN.monthlyActiveUsers} monthly active users. The admin console is at https://admin.geeth.world.`;

const short = `# ${SITE.name}

${intro}

## Products

${PRODUCTS.map((product) => `- [${product.title}](${url(`/products/${product.id}`)}): ${product.description}`).join('\n')}

## Guides

${guides.filter((one) => one.area === 'guides').map((one) => `- [${one.title}](${url(one.path)}): ${one.summary}`).join('\n')}

## Trust center

${guides.filter((one) => one.area === 'trust').map((one) => `- [${one.title}](${url(one.path)}): ${one.summary}`).join('\n')}

## Blog

${posts.map((post) => `- [${post.title}](${url(post.path)}) (${post.date}): ${post.summary}`).join('\n')}

## Company

- [About ${COMPANY.brand}](${url('/company')}): the company and its products.
${FAMILY.filter((one) => one.id !== 'geeth-world').map((one) => `- [${one.name}](${one.domain}): ${one.what}`).join('\n')}

## Optional

- [Full text of this website](${url('/llms-full.txt')}): every product page, guide and blog post in one file.
- [Pricing](${url('/pricing')}), [Security](${url('/security')}), [Contact](${url('/contact')})
`;

const full = `# ${SITE.name}: full text

${intro}

${PRODUCTS.map((product) => `---

# ${product.title}

Source: ${url(`/products/${product.id}`)}

${product.intro}

## How it works

${product.steps.map((step, i) => `${i + 1}. **${step.title}.** ${step.text}`).join('\n')}

## What you get

${product.points.map((point) => `- **${point.title}.** ${point.text}`).join('\n')}

## Good to know

${product.notes.map((note) => `- ${note}`).join('\n')}
`).join('\n')}
${posts.map((post) => `---

# ${post.title}

Source: ${url(post.path)} (${post.date})

${post.text.trim()}
`).join('\n')}
${guides.map((one) => `---

Source: ${url(one.path)}

${one.text.trim()}
`).join('\n')}`;

writeFileSync(join(site, 'llms.txt'), short);
writeFileSync(join(site, 'llms-full.txt'), full);
console.log(`llms.txt and llms-full.txt: ${PRODUCTS.length} products, ${guides.length} guides, ${posts.length} posts`);
