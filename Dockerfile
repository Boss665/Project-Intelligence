# Builds the app into a small image that runs on port 3000.
# Used by docker-compose on the VPS (see DEPLOY.md).

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:24-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# The test launch (src/lib/config.ts) is on unless this is 0; it's baked in at build time.
ARG NEXT_PUBLIC_TEST_LAUNCH=1
ENV NEXT_PUBLIC_TEST_LAUNCH=$NEXT_PUBLIC_TEST_LAUNCH
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:24-alpine AS run
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
# The database, uploaded files and the key-encryption secret live in /data.
# Mount a volume there (see DEPLOY.md) or they are lost on every rebuild.
ENV DATA_DIR=/data
RUN mkdir -p /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health >/dev/null || exit 1
CMD ["node", "server.js"]
