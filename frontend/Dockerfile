# syntax=docker/dockerfile:1
# Image du site Dohoun (Next.js en mode « standalone »). Construite depuis la racine du dépôt :
#   docker build -f frontend/Dockerfile -t dohoun-site .
# API_URL : adresse de l'API sur le réseau interne. Les réécritures de /api sont figées à la
# compilation ; les appels faits par le serveur du site la relisent au démarrage.

ARG NODE_IMAGE=node:26.14.0-trixie-slim

FROM ${NODE_IMAGE} AS build
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    CI=true \
    NEXT_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@12.21.0 && npm cache clean --force
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# Le script « prepare » de la racine active les hooks Git, absents de l'image.
RUN npm pkg delete scripts.prepare
COPY frontend/package.json frontend/
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter frontend
COPY frontend frontend
ARG API_URL=http://api:4000
ENV API_URL=${API_URL} \
    NEXT_OUTPUT=standalone
RUN pnpm --filter frontend build

FROM ${NODE_IMAGE} AS runtime
# Mises à jour de sécurité Debian ; npm, npx et corepack ne servent pas à l'exécution (et embarquent
# des dépendances signalées par les analyses d'images) : ils sont retirés.
RUN apt-get update && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/* \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
        /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
ARG API_URL=http://api:4000
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    API_URL=${API_URL}
WORKDIR /app
# Le serveur autonome reprend l'arborescence du dépôt : le site est sous frontend/.
COPY --from=build --chown=node:node /repo/frontend/.next/standalone ./
COPY --from=build --chown=node:node /repo/frontend/.next/static frontend/.next/static
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "frontend/server.js"]
