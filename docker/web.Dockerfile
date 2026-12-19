# Digest-pinned base images (tag kept in the reference for humans): a retagged
# image would otherwise change the build with no commit in between.
FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json ./apps/web/package.json
COPY apps/api/package.json ./apps/api/package.json
COPY apps/api/prisma ./apps/api/prisma
# --include-workspace-root: root devDeps (prisma) must be present for the root
# postinstall hook (prisma generate) — CI api-quality uses the same pattern.
COPY scripts/generate-prisma.mjs ./scripts/generate-prisma.mjs
RUN npm ci --workspace apps/web --include-workspace-root
COPY . .
WORKDIR /app/apps/web
ENV VITE_API_BASE_URL=/api/v1
RUN npm run build
# ---- runtime stage: minimal, patched nginx (fixes 4 HIGH in nginx:alpine's
# util-linux/libxml2 via the slimmer base + apk upgrade) ----
# nginx:1-alpine-slim
FROM nginx:1-alpine-slim@sha256:16e1ee2677b0d3bd86f318c5d92e53e77fd84ee60a51313f712b805367059865
# OS_PATCH_DATE is part of this layer's cache key. CI passes the UTC date, so a
# cached `apk upgrade` is at most a day old: a layer restored from the shared
# build cache once shipped busybox/openssl with fixed HIGH CVEs. Unset outside CI.
ARG OS_PATCH_DATE=unset
RUN echo "OS patches as of ${OS_PATCH_DATE}" && apk upgrade --no-cache
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
COPY docker/web.nginx.prod.conf /etc/nginx/conf.d/default.conf
# The security-header set is an include (see docker/nginx/security-headers.conf)
# so a location that adds its own Cache-Control cannot silently drop it — the
# defect F-87 found. Both configs (this prod one, and the local
# docker/web.nginx.conf that docker-compose.yml mounts) include this path.
COPY docker/nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
EXPOSE 80
EXPOSE 443
