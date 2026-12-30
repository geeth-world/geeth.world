# geeth.world (website)

The public website for geeth.world: what it does, pricing, security, and every customer guide. It is served at
https://geeth.world. It is made with Angular 22 and prerendered to plain HTML, so it needs no server code.
There are no third-party scripts, fonts or analytics. The sign-in pages are a different project
(`sso.geeth.world/`, served at https://sso.geeth.world).

## Pages

| Address | What |
| --- | --- |
| `/` | Home: a scroll-driven 3D opening (the globe, `src/app/parts/globe.ts`), three steps to add sign-in, the four layers, the feature groups, the latest posts and the GEETH family |
| `/products`, `/products/<id>` | One page per product: sign-in and SSO, roles and licences, app protection, shared links, email, payments, provisioning, security and reports, SDKs. Each says what it is, how it works, what you get and what to know, and links its guides |
| `/features` | Every feature, grouped, each linked to its guide |
| `/blog`, `/blog/<post>` | The blog, made from `blog/*.md` (see below), with an RSS feed at `/blog/feed.xml` |
| `/company` | GEETH, the company: the four GEETH sites, how we work, the address. Data in `src/app/family.ts` |
| `/pricing`, `/security`, `/contact` | Plans, how it is kept safe, how to reach us |
| `/guides`, `/guides/<page>` | The customer guides, made from guru (see below) |
| `/trust`, `/trust/<page>` | The trust pages, made from guru |
| `/docs` | Leads to `/guides` |

Every address is a real HTML file (`<address>/index.html`), so search engines and links work without
JavaScript. **Search** (the button in the docs, or `/` or Ctrl+K) searches every guide in the browser.

## Search engines and sharing

- Every page sets its title, a description, a canonical address on `https://geeth.world` (`SITE.url`), and the
  Open Graph and Twitter tags chat apps and social networks read, with `public/og.png` (1200 × 630) as the picture.
  `describer()` and `about()` in `src/app/about.ts` do it; the shell sets the canonical address on every navigation.
- Structured data (schema.org JSON-LD): Organization, WebSite and SoftwareApplication on the home page;
  breadcrumbs on every page; WebPage with a HowTo on product pages; TechArticle on guides. A guide's description is
  its first paragraph (`summary`, made by `tools/markdown.ts`).
- `npm run build` writes `sitemap.xml` (every prerendered page except 404 and redirects; `tools/sitemap.ts`), and
  `public/robots.txt` points to it. The 404 page is `noindex`.
- **AI assistants and answer engines.** `public/robots.txt` names and allows the crawlers of ChatGPT (GPTBot,
  OAI-SearchBot, ChatGPT-User), Claude (ClaudeBot, Claude-User, Claude-SearchBot), Perplexity, Google (Gemini via
  Google-Extended), Apple, Meta, Amazon, Mistral, Cohere, You.com, DuckDuckGo and Common Crawl, as well as the search
  engines. `npm run build` also writes `llms.txt` (a map of the site for language models, see llmstxt.org) and
  `llms-full.txt` (every product, post, guide and trust page as plain Markdown), in `tools/ai.ts`.
- Online at the github.io address, `tools/online.ts` rewrites `https://geeth.world` in every page, the sitemap and
  the text files to the real address (`SITE_URL`, from the Pages step), so canonical links point where the site is.
  When the domain is set up, the rewrite does nothing.
- After the first deploy, add the sitemap in Google Search Console and Bing Webmaster Tools (Bing also feeds
  ChatGPT and Copilot search).
- `public/og.png`, `public/icon-512.png` and `public/apple-touch-icon.png` are drawn from the logo. To remake them,
  render the logo with a headless browser at those sizes.

## The docs come from guru

The guides are not written here. `npm run guides` (part of `start`, `start:dev` and `build`) reads the
Markdown in `../guru.geeth.world` (or `./guru`) and writes one page module per guide into
`src/app/docs/made/`, which is not committed. It also:

- turns links between guides into site addresses, and stops with an error if a link or `#anchor` leads nowhere;
- copies the files the guides link to, such as `guides/openapi/geeth-sso.yaml`, into `public/guides/`;
- groups the guides in the side list (`GUIDE_GROUPS` in `tools/guides.ts`). A new guide nobody grouped lands in **More**.

The addresses follow guru's layout, so links to guru pages keep working on geeth.world. To change a
guide, change it in guru; guru's rules (nothing internal on a public page) apply.

## Develop

```sh
npm ci
npm run start:dev      # http://localhost:7400 (needs ../guru.geeth.world and ../libs/ts/internal/theme)
npm run build          # dist/website/browser, every page prerendered
```

In Docker, the `site` service of the main project runs the same thing; an edit to guru rebuilds it.

## The blog

Each post is a Markdown file in `blog/`, with a header:

```
---
title: Apps that ask before they start
date: 2026-12-29
description: One sentence for search engines and the post list.
tags: app protection, start keys, security
---
```

`tools/blog.ts` (part of `npm run guides`) turns them into `src/app/blog/made/` and `public/blog/feed.xml`; both are
made at build time and not committed. Links are site addresses starting with `/` (`/products/shared-links`,
`/guides/share-links`, `/blog/other-post`); the build stops on a link to a page that does not exist. The same rule as
everywhere: only write what the product does.

## Look and logo

- The look is **Geeth Theme** (`@geeth.io/theme`, from `../libs/ts/internal/theme`), loaded as Sass
  partials in `src/theme.scss`; the website's own layout is in `src/styles.css`. The theme picker sits
  in the header. See `docs/theme.md` in the main project.
- The logo is a globe drawn as a G: a ring open on the right, one meridian, and the equator in the
  accent colour, which closes the G. `src/app/parts/logo.ts` draws it in the theme's colours;
  `public/favicon.svg` (the tab icon, a blue tile) and `public/logo.svg` (mark and wordmark) are the
  same drawing as files, for use elsewhere.
- Icons are Geeth Theme's (`findIcon` and `iconSvg`, see the theme's docs/icons.md), drawn by `<gw-icon name>` in
  `src/app/parts/icon.ts`; they follow the icon style picked in the theme panel. A product's icon is its `icon` in
  `src/app/products.ts`.
- The 3D effects use only CSS and one canvas: the home opening is a sticky stage whose `--p` goes from 0 to 1 as you
  scroll; sections rise in with scroll-driven animations (`animation-timeline: view()`) where the browser has them,
  and are simply shown where it does not. With "reduce motion" on, nothing moves.

## Put it online (GitHub Pages)

GitHub Pages needs **no secrets**. The website is built on your machine inside the main project, where guru and
Geeth Theme sit beside this folder, and the finished files are committed in `site/`:

```sh
npm run pages      # builds every page, then copies dist/website/browser to site/
git add site && git commit -m "Website: …" && git push
```

`.github/workflows/website.yml` runs when `site/` changes (or by hand) and publishes it. guru and the theme are
private, and the theme is proprietary (its NOTICE forbids copying it), so this public project holds only the
finished website, which every visitor downloads anyway. Run `npm run pages` and commit `site/` whenever a page,
a guide in guru or the theme changes; until then the published website stays as it was.

CI (`.github/workflows/ci.yml`) needs no secrets either: it checks the npm packages for known security problems and
that `site/` is complete. If the optional secrets `GURU_TOKEN` and `THEME_TOKEN` (read-only tokens for guru and the
theme, as Actions and Dependabot secrets, with the variable `THEME_REF` for the theme's branch) are ever set, it also
builds every page, and Dependabot pull requests merge themselves after that build. CodeQL skips `site/` and scans the
sources.

Dependabot here updates only the GitHub Actions pins. It cannot update the npm packages: `package.json` installs Geeth
Theme from `../libs/ts/internal/theme`, which exists only in the main project (Dependabot reports
`path_dependencies_not_reachable`). Update them in the main project: `npm outdated`, `npm install <package>@<version>`,
`npm run pages`, then commit `package.json`, `package-lock.json` and `site/`. CI's `npm audit` still flags known
security problems in the lock file on every push.

This project is public, while the main project is private, so its CI is its own instead of the main project's shared
test workflow: GitHub does not let a public project use a workflow from a private one.

Then:

1. Settings → Pages → Source: **GitHub Actions**. (This project is public, so any GitHub plan can use Pages.)
2. Settings → Pages → Custom domain: `geeth.world`, then **Enforce HTTPS**.
3. At the DNS provider: `A` records for `geeth.world` to `185.199.108.153`, `185.199.109.153`,
   `185.199.110.153` and `185.199.111.153`, and a `CNAME` for `www` to `geeth-world.github.io`.

Until the domain points here, the website is at `https://geeth-world.github.io/geeth.world/`: the workflow
rewrites the base address of a copy of `site/` for that folder (`tools/online.ts`) and writes `404.html` and `.nojekyll`.
The workflow reads the folder (or `/` once the custom domain is on) from GitHub Pages on every run, so the first run
after switching the domain on builds for the domain's root; until a run happens, the old folder build keeps loading
styles and scripts from `/geeth.world/` and the pages look unstyled. Run the workflow by hand (Actions → website →
Run workflow) right after step 2. Redirect pages (such as `/docs`) are pointed into the
folder too.

Instead of Pages, `Dockerfile` in this folder serves the same files (`docker compose up --build`, needs
the full main project; see docs/deployment.md, "Run one app with Docker"). Wherever it is served, send
`Content-Security-Policy: frame-ancestors 'none'; form-action 'none'; base-uri 'self'; object-src 'none'`
and `X-Frame-Options: DENY`: the framing rules cannot be set from the page. GitHub Pages cannot send
headers, so it also cannot stop other sites framing the website.

## Editing content

- Addresses, the contact mailbox (`SITE.contactEmail`, GEETH's `admin@geeth.consulting`)
  and the free plan's limits: `src/app/site.ts`.
- The product pages: `src/app/products.ts` (one entry per product). The feature list: `src/app/features.ts`. Page text: `src/app/pages/`. Titles and descriptions: `src/app/config.ts`.
- Only write what the code and the customer guides support: no customers, logos, quotes, numbers
  or certifications that do not exist. Pricing shows the real free limits and "Contact us"; add
  prices only when real plans have them.
