// npm run pages: builds the website and puts the finished files in site/, which the Pages workflow publishes.
// Run it inside the main project (guru and Geeth Theme beside this folder), then commit site/ with the change.
// Only finished pages go in site/: the theme is proprietary and may not be copied into this public project.

import { cpSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const built = join(root, 'dist', 'website', 'browser');
const site = join(root, 'site');
if (!existsSync(join(built, 'index.html'))) throw new Error('No finished website: run npm run build first');
rmSync(site, { recursive: true, force: true });
cpSync(built, site, { recursive: true });
console.log('site/ holds the finished website: commit it, and the website workflow puts it online');
