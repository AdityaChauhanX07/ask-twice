FROM node:22-bookworm-slim AS base
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches patches
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/

FROM base AS build
RUN pnpm install --frozen-lockfile --filter '@ask-twice/web...'
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/web apps/web
RUN NEXT_TELEMETRY_DISABLED=1 pnpm build

FROM node:22-bookworm-slim AS web
ENV NODE_ENV=production HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static apps/web/.next/static
COPY --from=build /app/apps/web/public apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]

# Also runs the migrations: packages/db/src/migrate.ts.
FROM base AS worker
ENV NODE_ENV=production
RUN apt-get update \
  && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-hin \
  && rm -rf /var/lib/apt/lists/*
RUN pnpm install --frozen-lockfile --prod --filter '@ask-twice/worker...'
COPY packages packages
COPY apps/worker apps/worker
USER node
CMD ["node", "apps/worker/src/index.ts"]
