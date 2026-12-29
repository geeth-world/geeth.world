# geeth.world (website)

The public website for geeth.world: what it does, pricing, security, and every customer guide. It is served at
https://geeth.world. It is made with Angular 22 and prerendered to plain HTML, so it needs no server code.
There are no third-party scripts, fonts or analytics. The sign-in pages are a different project
(`sso.geeth.world/`, served at https://sso.geeth.world).

## Pages

| Address | What |
| --- | --- |
| `/` | Home: what geeth.world is, three steps to add sign-in, the feature groups |
| `/products`, `/products/<id>` | One page per product: sign-in and SSO, roles and licences, app protection, shared links, email, payments, provisioning, security and reports, SDKs. Each says what it is, how it works, what you get and what to know, and links its guides |
| `/features` | Every feature, grouped, each linked to its guide |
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

## Look and logo

- The look is **Geeth Theme** (`@geeth.io/theme`, from `../libs/ts/internal/theme`), loaded as Sass
  partials in `src/theme.scss`; the website's own layout is in `src/styles.css`. The theme picker sits
  in the header. See `docs/theme.md` in the main project.
- The logo is a globe drawn as a G: a ring open on the right, one meridian, and the equator in the
  accent colour, which closes the G. `src/app/parts/logo.ts` draws it in the theme's colours;
  `public/favicon.svg` (the tab icon, a blue tile) and `public/logo.svg` (mark and wordmark) are the
  same drawing as files, for use elsewhere.

## Put it online (GitHub Pages)

`.github/workflows/website.yml` builds the website on every push to `main`, once a day (guru changes
on its own) and when started by hand, and puts it on GitHub Pages. It checks out this project, guru and
the theme side by side, as in the main project. guru and the theme are private, so it needs two
**secrets** (Settings → Secrets and variables → Actions):

| Secret | A fine-grained token with |
| --- | --- |
| `GURU_TOKEN` | Contents: read-only, on `geeth-world/guru.geeth.world` |
| `THEME_TOKEN` | Contents: read-only, on `geeth-core/theme` (a separate token: it belongs to another owner) |

The variable `THEME_REF` picks the theme's branch or commit (default `main`); set it to the commit
the main project pins until the theme's `main` has the app stylesheet.

Then:

1. Settings → Pages → Source: **GitHub Actions**. Pages for a private project needs a paid GitHub plan;
   otherwise make this project public (the website is public anyway).
2. Settings → Pages → Custom domain: `geeth.world`, then **Enforce HTTPS**.
3. At the DNS provider: `A` records for `geeth.world` to `185.199.108.153`, `185.199.109.153`,
   `185.199.110.153` and `185.199.111.153`, and a `CNAME` for `www` to `geeth-world.github.io`.

Until the domain points here, the website is at `https://geeth-world.github.io/geeth.world/`:
`npm run online` rewrites the base address for that folder and writes `404.html` and `.nojekyll`.

Instead of Pages, `Dockerfile` in this folder serves the same files (`docker compose up --build`, needs
the full main project; see docs/deployment.md, "Run one app with Docker"). Wherever it is served, send
`Content-Security-Policy: frame-ancestors 'none'; form-action 'none'; base-uri 'self'; object-src 'none'`
and `X-Frame-Options: DENY`: the framing rules cannot be set from the page. GitHub Pages cannot send
headers, so it also cannot stop other sites framing the website.

## Editing content

- Addresses, the contact mailbox (`SITE.contactEmail`, currently the placeholder `hello@geeth.world`)
  and the free plan's limits: `src/app/site.ts`.
- The product pages: `src/app/products.ts` (one entry per product). The feature list: `src/app/features.ts`. Page text: `src/app/pages/`. Titles and descriptions: `src/app/config.ts`.
- Only write what the code and the customer guides support: no customers, logos, quotes, numbers
  or certifications that do not exist. Pricing shows the real free limits and "Contact us"; add
  prices only when real plans have them.
