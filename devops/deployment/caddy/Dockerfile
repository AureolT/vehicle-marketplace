# syntax=docker/dockerfile:1
# Caddy avec le module de limites de débit par visiteur (github.com/mholt/caddy-ratelimit).
#   docker build -t dohoun-caddy devops/deployment/caddy
# Compilé avec un Go corrigé et des modules plus récents que ceux de la version publiée de Caddy, pour
# fermer les vulnérabilités signalées par l'analyse de l'image (docker save + trivy image --input).
ARG CADDY_VERSION=2.11.4
ARG GO_IMAGE=golang:1.26.10-alpine

FROM ${GO_IMAGE} AS build
ARG CADDY_VERSION
RUN go install github.com/caddyserver/xcaddy/cmd/xcaddy@v0.4.5
# --replace fixe la version d'une dépendance de Caddy sans l'importer comme module.
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    xcaddy build v${CADDY_VERSION} \
    --output /usr/bin/caddy \
    --with github.com/mholt/caddy-ratelimit@v0.1.0 \
    --replace github.com/go-jose/go-jose/v4=github.com/go-jose/go-jose/v4@v4.1.6 \
    --replace github.com/klauspost/compress=github.com/klauspost/compress@v1.18.7 \
    --replace golang.org/x/crypto=golang.org/x/crypto@v0.55.0 \
    --replace golang.org/x/net=golang.org/x/net@v0.62.0 \
    --replace golang.org/x/text=golang.org/x/text@v0.41.0 \
    --replace google.golang.org/grpc=google.golang.org/grpc@v1.84.0

FROM caddy:${CADDY_VERSION}-alpine
# Correctifs de sécurité des paquets Alpine parus depuis la publication de l'image de base.
RUN apk upgrade --no-cache
COPY --from=build /usr/bin/caddy /usr/bin/caddy
