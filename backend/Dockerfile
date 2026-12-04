# syntax=docker/dockerfile:1
# Image de l'API Dohoun. Construite depuis la racine du dépôt :
#   docker build -f backend/Dockerfile -t dohoun-api .
# Cibles : « runtime » (l'API, par défaut) et « migrate » (applique les migrations Prisma puis s'arrête).

ARG NODE_IMAGE=node:26.14.0-trixie-slim

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    CI=true
# OpenSSL : requis par le moteur de migration de Prisma.
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && npm install -g pnpm@12.21.0 \
    && npm cache clean --force
WORKDIR /repo

# Dépendances complètes, client Prisma généré, compilation.
FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# Le script « prepare » de la racine active les hooks Git, absents de l'image.
RUN npm pkg delete scripts.prepare
COPY backend/package.json backend/prisma.config.ts backend/
COPY backend/prisma backend/prisma
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter backend
COPY backend backend
RUN pnpm --filter backend build

# Migrations : le CLI Prisma (dépendance de développement) et les fichiers de migration.
FROM build AS migrate
WORKDIR /repo/backend
USER node
CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

# Dépendances de production seules, sans scripts d'installation.
FROM base AS prod-deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# Le script « prepare » de la racine active les hooks Git, absents de l'image.
RUN npm pkg delete scripts.prepare
COPY backend/package.json backend/
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --prod --ignore-scripts --filter backend

FROM ${NODE_IMAGE} AS runtime
# Mises à jour de sécurité Debian ; npm, npx et corepack ne servent pas à l'exécution (et embarquent
# des dépendances signalées par les analyses d'images) : ils sont retirés.
RUN apt-get update && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/* \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
        /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
ENV NODE_ENV=production \
    PORT=4000
WORKDIR /app
COPY --from=prod-deps --chown=node:node /repo/node_modules node_modules
COPY --from=prod-deps --chown=node:node /repo/backend/node_modules backend/node_modules
COPY --from=build --chown=node:node /repo/backend/package.json backend/package.json
COPY --from=build --chown=node:node /repo/backend/dist backend/dist
WORKDIR /app/backend
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/v1/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "dist/main.js"]
