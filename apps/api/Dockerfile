FROM node:24-bookworm-slim AS base

WORKDIR /app

RUN npm install --global pnpm@10.0.0

FROM base AS build

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY packages/contracts/package.json ./packages/contracts/package.json

RUN pnpm install --frozen-lockfile

COPY . .

RUN pnpm --filter @sentinelpay/api build

FROM base AS production-deps

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY packages/contracts/package.json ./packages/contracts/package.json

RUN pnpm install --prod --frozen-lockfile --filter @sentinelpay/api

FROM node:24-bookworm-slim AS runtime

ENV NODE_ENV=production
ENV API_PORT=3000

WORKDIR /app

COPY --from=production-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=production-deps --chown=node:node /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=production-deps --chown=node:node /app/apps/api/package.json ./apps/api/package.json

COPY --from=build --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=build --chown=node:node /app/apps/api/scripts ./apps/api/scripts
COPY --from=build --chown=node:node /app/apps/api/src/migrations ./apps/api/src/migrations

USER node

EXPOSE 3000

CMD ["node", "apps/api/dist/main.js"]
