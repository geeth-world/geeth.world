// Makes the blog from the Markdown in blog/: one page module per post, the list of posts, and the RSS feed.
// Part of `npm run guides` (so of start and build). A post begins with a header between two lines of ---:
//   title, date (YYYY-MM-DD), description (one sentence for search engines), tags (comma separated).
// Links in posts are site addresses (/products/email, /guides/share-links#permissions); a link that leads to
// no page stops the build.

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { PRODUCT_IDS } from '../src/app/products.ts';
import { SITE } from '../src/app/site.ts';
import { convert } from './markdown.ts';

const root = join(import.meta.dirname, '..');
const from = join(root, 'blog');
const to = join(root, 'src', 'app', 'blog', 'made');
const guru = [join(root, '..', 'guru.geeth.world'), join(root, 'guru')].find((dir) => existsSync(join(dir, 'guides')));

const PAGES = new Set(['', 'products', 'features', 'pricing', 'security', 'contact', 'company', 'blog', 'guides', 'trust']);
const files = existsSync(from) ? readdirSync(from).filter((name) => name.endsWith('.md')).sort() : [];
const slugs = new Set(files.map((name) => name.slice(0, -3)));

/** Whether a site address (without the slash in front and the #part) is a page of the website. */
function isPage(path: string): boolean {
  if (PAGES.has(path)) return true;
  const [area, page, more] = path.split('/');
  if (more !== undefined) return false;
  if (area === 'products') return PRODUCT_IDS.includes(page!);
  if (area === 'blog') return slugs.has(page!);
  if ((area === 'guides' || area === 'trust') && guru) return existsSync(join(guru, area, `${page}.md`));
  return false;
}

interface Post { slug: string; title: string; date: string; description: string; tags: string[]; minutes: number }
const posts: Post[] = [];
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });

for (const name of files) {
  const slug = name.slice(0, -3);
  const source = readFileSync(join(from, name), 'utf8').replace(/\r/g, '');
  const head = /^---\n([\s\S]*?)\n---\n/.exec(source);
  if (!head) throw new Error(`blog/${name} needs a header between two lines of ---`);
  const fields = Object.fromEntries(head[1]!.split('\n').map((line) => [line.slice(0, line.indexOf(':')).trim(), line.slice(line.indexOf(':') + 1).trim()]));
  for (const field of ['title', 'date', 'description']) if (!fields[field]) throw new Error(`blog/${name} has no ${field}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fields['date']!)) throw new Error(`blog/${name}: the date is not YYYY-MM-DD`);
  const body = `# ${fields['title']}\n\n${source.slice(head[0].length)}`;
  const doc = convert(body, (address) => {
    if (/^(https?:|mailto:)/.test(address)) return address;
    if (!address.startsWith('/')) throw new Error(`blog/${name}: write links as site addresses that begin with /: ${address}`);
    const [path = '', part] = address.slice(1).split('#');
    const clean = path.replace(/\/$/, '');
    if (!isPage(clean)) throw new Error(`blog/${name} links to a page that does not exist: ${address}`);
    return `${clean}${part ? `#${part}` : ''}`;
  });
  const words = source.split(/\s+/).length;
  posts.push({ slug, title: fields['title']!, date: fields['date']!, description: fields['description']!, tags: (fields['tags'] ?? '').split(',').map((tag) => tag.trim()).filter(Boolean), minutes: Math.max(1, Math.round(words / 220)) });
  writeFileSync(join(to, `${slug}.ts`), `export default ${JSON.stringify(doc)};\n`);
}
posts.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));

writeFileSync(join(to, 'index.ts'), `// Made by tools/blog.ts from blog/. Do not change it here.
import type { Doc } from '../../doc.ts';

export interface Post { slug: string; title: string; date: string; description: string; tags: string[]; minutes: number }
export const POSTS: Post[] = ${JSON.stringify(posts, null, 2)};
export const BODIES: Record<string, () => Promise<{ default: Doc }>> = {
${posts.map((post) => `  ${JSON.stringify(post.slug)}: () => import('./${post.slug}.ts'),`).join('\n')}
};
`);

// RSS, for feed readers and the search engines and assistants that follow feeds.
const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const items = posts.map((post) => `    <item>
      <title>${escape(post.title)}</title>
      <link>${SITE.url}/blog/${post.slug}</link>
      <guid isPermaLink="true">${SITE.url}/blog/${post.slug}</guid>
      <pubDate>${new Date(`${post.date}T12:00:00Z`).toUTCString()}</pubDate>
      <description>${escape(post.description)}</description>
${post.tags.map((tag) => `      <category>${escape(tag)}</category>`).join('\n')}
    </item>`);
mkdirSync(join(root, 'public', 'blog'), { recursive: true });
writeFileSync(join(root, 'public', 'blog', 'feed.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${SITE.name} blog</title>
    <link>${SITE.url}/blog</link>
    <atom:link href="${SITE.url}/blog/feed.xml" rel="self" type="application/rss+xml" />
    <description>How geeth.world is built: single sign-on, access control and keeping apps safe.</description>
    <language>en</language>
${items.join('\n')}
  </channel>
</rss>
`);
console.log(`${posts.length} blog posts`);
