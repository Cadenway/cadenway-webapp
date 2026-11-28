# syntax=docker/dockerfile:1

# Node 24 on Alpine, pinned by tag and digest; Renovate updates both together.
FROM node:24.22.3-alpine3.24@sha256:98e4e60b35fd50143e1838da2957488c25aa3a3efbd48bb679923f77d6d3d873 AS build
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
ENV NG_CLI_ANALYTICS=false
WORKDIR /app
# Corepack installs the pnpm version named by `packageManager` in package.json.
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
# The @cadenway/* packages are private, and pnpm ignores a token written in the project .npmrc.
# The install steps therefore mount a user-level npmrc as a build secret: it exists for that step
# only and reaches no layer. Build with `docker build --secret id=npmrc,env=NPMRC .`.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    --mount=type=secret,id=npmrc,target=/root/.npmrc,required=true \
    pnpm install --frozen-lockfile --ignore-scripts --store-dir /pnpm/store
COPY angular.json tsconfig.json tsconfig.app.json .postcssrc.json ./
COPY public ./public
COPY src ./src
# One build per locale, dist/cadenway-webapp/browser/en/ and fr/. config.json is served from the
# site root only, so the copies the public assets leave in each locale are dropped.
RUN pnpm build && find dist/cadenway-webapp/browser -mindepth 2 -maxdepth 2 -name config.json -delete

# Static files behind an unprivileged nginx (uid 101, port 8080).
FROM nginxinc/nginx-unprivileged:1.30.6-alpine3.24@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03 AS runtime
# The main configuration loads njs, which chooses the locale of an address without a segment.
COPY deploy/nginx-main.conf /etc/nginx/nginx.conf
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY deploy/locale-redirect.mjs /etc/nginx/njs/locale-redirect.mjs
# /usr/share/nginx/html/en/ and fr/ hold the locale builds; config.json sits at the root, where the
# environment mounts its own over these local defaults.
COPY --from=build /app/dist/cadenway-webapp/browser /usr/share/nginx/html
COPY public/config.json /usr/share/nginx/html/config.json
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/health/ready || exit 1
