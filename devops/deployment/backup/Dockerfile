# syntax=docker/dockerfile:1
# Sauvegardes de Dohoun (documentation/SAUVEGARDES.md) : base PostgreSQL chiffrée par restic toutes les
# 6 heures, copie chiffrée du bucket des fichiers chaque nuit, restauration vérifiée chaque mois.
#   docker build -t dohoun-backup devops/deployment/backup
ARG ALPINE_IMAGE=alpine:3.23

FROM ${ALPINE_IMAGE}
# Client PostgreSQL de la même version que le serveur (postgres:17-alpine dans compose.yml).
RUN apk upgrade --no-cache \
    && apk add --no-cache \
        ca-certificates \
        curl \
        postgresql17-client \
        rclone \
        restic \
        supercronic \
        tzdata \
    && adduser -D -h /home/backup backup
ENV TZ=Africa/Porto-Novo
# Scripts dans /usr/local/lib/dohoun-backup, appelés par leur nom (backup-database, restore-check…).
COPY --chmod=0755 scripts/ /usr/local/lib/dohoun-backup/
COPY --chmod=0755 crontab /usr/local/lib/dohoun-backup/crontab
RUN for script in entrypoint backup-database prune-backups sync-files restore-check restore-database; do \
        ln -s "/usr/local/lib/dohoun-backup/${script}.sh" "/usr/local/bin/${script}"; \
    done
USER backup
WORKDIR /home/backup
ENTRYPOINT ["entrypoint"]
CMD ["supercronic", "-json", "/usr/local/lib/dohoun-backup/crontab"]
