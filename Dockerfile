# syntax=docker/dockerfile:1
# The marketing website (geeth.world, same-named project): built once, then served as static
# files by a tiny Node server (sso-api.geeth.world/deploy/static/server.ts). It calls no API and loads nothing from
# other sites.
#
#   docker build -f geeth.world/Dockerfile -t geeth/website .
#
# Production: pin the base image by digest (see sso-api.geeth.world/Dockerfile):
#   docker build --build-arg NODE_IMAGE=node:26-alpine@sha256:<digest> ...
ARG NODE_IMAGE=node:26-alpine

FROM ${NODE_IMAGE} AS build
WORKDIR /src/geeth.world
# Geeth Theme (libs/ts/internal/theme, @geeth.io/theme): package.json installs it from this folder, so it is copied first.
COPY libs/ts/internal/theme /src/libs/ts/internal/theme
COPY geeth.world/package.json geeth.world/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY geeth.world/ ./
RUN npx ng build --configuration production

FROM ${NODE_IMAGE}
# Script limits come from the build's <meta> CSP (hashes); framing rules only work as a header.
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 SITE_DIR=/app/site \
    CONTENT_SECURITY_POLICY="frame-ancestors 'none'; form-action 'none'; base-uri 'self'; object-src 'none'"
WORKDIR /app
COPY sso-api.geeth.world/deploy/static/server.ts ./server.ts
COPY --from=build /src/geeth.world/dist/geeth-world-site/browser ./site
USER node
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
ENTRYPOINT ["node", "server.ts"]
