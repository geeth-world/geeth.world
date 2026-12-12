# geeth.world (marketing website)

The public marketing website for geeth.world, served at https://geeth.world. Angular 22, static files, no backend, no third-party
scripts, fonts or analytics. The sign-in pages are a different project (`sso.geeth.world/`, served at
https://sso.geeth.world).

Pages: Home (`/`), Features, Pricing, Security, Contact and a 404 page. Each has its own title and
description (set with Angular's `Title` and `Meta`, from `src/app/routes.ts`). There is no router
package: each page is its own address and the web server answers every path without a file
extension with `index.html`.

## Develop

```sh
npm ci
npm run start:dev      # http://localhost:7400
npm test               # unit tests (Vitest)
```

## Production

```sh
npm run build          # dist/geeth-world-site/browser
npm start              # serves the production build locally on port 7400
```

Serve `dist/geeth-world-site/browser` from https://geeth.world (the image is
`Dockerfile` in this folder). Send these headers: the framing
rules cannot be set from the page, `Content-Security-Policy: frame-ancestors 'none'; form-action 'none'; base-uri 'self'; object-src 'none'`
and `X-Frame-Options: DENY`.

## Editing content

- Addresses, the contact mailbox (`SITE.contactEmail`, currently the placeholder
  `hello@geeth.world`) and the free plan's limits: `src/app/site.ts`.
- Page text: `src/app/pages.ts`. Titles and descriptions: `src/app/routes.ts`.
- Only write what the code and the customer guides support: no customers, logos, quotes, numbers
  or certifications that do not exist. Pricing shows the real free limits and "Contact us"; add
  prices only when real plans have them.

## Docker

`docker compose up --build` in this folder serves the built website on http://localhost:7400 (needs the full root checkout). See docs/deployment.md, "Run one app with Docker".
