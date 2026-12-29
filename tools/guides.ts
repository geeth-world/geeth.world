// Makes the pages under /guides and /trust from guru, the Markdown of the customer guides and the trust center:
// npm run guides. guru is a project of its own (guru.geeth.world). It is looked for beside this folder, as in the main
// project of geeth.world, and in the folder guru here (where the website workflow puts it).

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';

import { convert, partsOf } from './markdown.ts';
import type { Guide } from './markdown.ts';

const root = join(import.meta.dirname, '..');
const guru = [join(root, '..', 'guru.geeth.world'), join(root, 'guru')].find((folder) => existsSync(join(folder, 'guides', 'README.md')));
if (!guru) throw new Error('guru is missing: it belongs beside this folder (guru.geeth.world) or in the folder guru here');
const to = join(root, 'src', 'app', 'docs', 'made');
const files = join(root, 'public', 'guides');

/** The groups of the guides at the side of every guide. A guide that is in none of them goes into More. */
const GUIDE_GROUPS: [string, string[]][] = [
  ['Start here', ['developers', 'getting-started', 'adding-apps', 'team-and-admin-roles']],
  ['Add sign-in to your apps', ['integrating-web-apps', 'sso-sdk', 'starting-apps', 'live-runtime', 'native-apps', 'websockets', 'popup-and-embedded-login', 'other-languages']],
  ['Who can open what', ['permissions', 'resources', 'rbac-sdk', 'licences', 'guest-sessions']],
  ['Sign-in and policy', ['security-policy', 'single-sign-on', 'branding', 'custom-domain', 'federation', 'automatic-accounts']],
  ['Software and automation', ['service-accounts', 'machine-to-machine', 'provisioning']],
  ['Built-in services', ['share-links', 'payments', 'email', 'billing']],
  ['Security and reports', ['security-scan', 'reports', 'sdk-updates']],
  ['Reference', ['token-reference', 'protocol-reference', 'errors']],
  ['For the people who sign in', ['account-help']],
];

type Group = { title: string; pages: { path: string; title: string }[] };
const docs = new Map<string, Guide>();
const links: [string, string, string][] = [];

/** Where a link in a page of guru leads on the website: an address below the base, without a slash in front. */
function linkOf(from: string, address: string): string {
  if (/^(https?:|mailto:)/.test(address)) return address;
  const [path = '', part = ''] = address.split('#');
  const target = path ? posix.normalize(posix.join(posix.dirname(from), path)) : from;
  if (!target.endsWith('.md')) {
    // A file that is not a page, such as the OpenAPI file: it is copied next to the guides.
    if (!target.startsWith('guides/')) throw new Error(`${from} links to a file outside the guides: ${address}`);
    const source = join(guru!, target);
    if (!existsSync(source)) throw new Error(`${from} links to a file that is missing: ${address}`);
    mkdirSync(dirname(join(root, 'public', target)), { recursive: true });
    copyFileSync(source, join(root, 'public', target));
    return target;
  }
  let page = target.slice(0, -3).replace(/(^|\/)README$/, '');
  if (page === '') page = 'guides'; // guru's own front page: here the guides are the front of the docs
  links.push([from, page, part]);
  return part ? `${page}#${part}` : page;
}

const fileOf = (path: string) => (path === 'guides' || path === 'trust' ? `${path}/index` : path);

rmSync(to, { recursive: true, force: true });
rmSync(files, { recursive: true, force: true });
for (const area of ['guides', 'trust']) {
  for (const file of readdirSync(join(guru, area)).filter((f) => f.endsWith('.md'))) {
    const from = `${area}/${file}`;
    const page = file === 'README.md' ? area : `${area}/${file.slice(0, -3)}`;
    docs.set(page, convert(readFileSync(join(guru, from), 'utf8'), (address) => linkOf(from, address)));
  }
}
for (const [from, page, part] of links) {
  const target = docs.get(page);
  if (!target || (part && !target.html.includes(`id="${part}"`))) throw new Error(`${from} has a broken link to ${page} ${part}`);
}

const guides = [...docs.keys()].filter((path) => path.startsWith('guides/')).map((path) => path.slice('guides/'.length));
const listed = GUIDE_GROUPS.flatMap(([, names]) => names);
const unknown = listed.filter((name) => !guides.includes(name));
const more = guides.filter((name) => !listed.includes(name)).sort();
const entry = (path: string) => ({ path, title: docs.get(path)!.title });
const groups: Record<'guides' | 'trust', Group[]> = {
  guides: [
    ...GUIDE_GROUPS.map(([title, names]) => ({ title, pages: names.filter((name) => guides.includes(name)).map((name) => entry(`guides/${name}`)) })),
    { title: 'More', pages: more.map((name) => entry(`guides/${name}`)) },
  ].filter((group) => group.pages.length),
  trust: [{ title: 'Trust center', pages: [...docs.keys()].filter((path) => path.startsWith('trust/')).sort().map(entry) }],
};

for (const [path, doc] of docs) {
  const file = join(to, `${fileOf(path)}.ts`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `export default ${JSON.stringify(doc)};\n`);
}
writeFileSync(join(to, 'index.ts'), `// Made by tools/guides.ts from guru. Do not change it here.
import type { Doc } from '../../doc.ts';

export const GROUPS = ${JSON.stringify(groups, null, 2)};

export const DOCS: Record<string, () => Promise<{ default: Doc }>> = {
${[...docs.keys()].sort().map((path) => `  '${path}': () => import('./${fileOf(path)}.ts'),`).join('\n')}
};
`);
const parts = [...docs].flatMap(([path, doc]) => partsOf(doc).map((part) => [path, doc.title, part.id, part.heading, part.text]));
writeFileSync(join(to, 'all-parts.ts'), `import type { Part } from '../../find.ts';\nexport default ${JSON.stringify(parts)} as Part[];\n`);
if (unknown.length) console.log(`not in guru (yet): ${unknown.join(', ')}`);
if (more.length) console.log(`in the group More: ${more.join(', ')}`);
console.log(`${docs.size} pages from ${guru}, ${links.length} links`);
