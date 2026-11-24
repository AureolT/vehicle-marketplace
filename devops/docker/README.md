# Infrastructure locale (Docker)

Services nécessaires au développement, lancés avec docker-compose :

| Service     | Image               | Rôle                                   | Accès local                                  |
|-------------|---------------------|----------------------------------------|----------------------------------------------|
| postgres    | postgres:17-alpine  | Base principale + base de test         | `127.0.0.1:5432`                             |
| redis       | redis:7.4-alpine    | Cache et files BullMQ (AOF activé)     | `127.0.0.1:6379` (mot de passe obligatoire)  |
| rustfs      | rustfs/rustfs:1.0.6 | Stockage de fichiers compatible S3     | API `http://127.0.0.1:9000`                  |
|             |                     |                                        | Console http://127.0.0.1:9001/rustfs/console/ |
| rustfs-init | rustfs/rustfs:1.0.6 | Crée le bucket privé puis s'arrête     | —                                            |

Les ports sont liés à `127.0.0.1` uniquement : les services ne sont pas exposés sur le réseau local.
Les données sont conservées dans des volumes Docker nommés (`vehicle-marketplace_postgres-data`,
`vehicle-marketplace_redis-data`, `vehicle-marketplace_rustfs-data`).

> **Pourquoi RustFS et pas MinIO ?** MinIO ne publie plus d'images Docker depuis fin 2025.
> RustFS est un serveur S3 open source (Apache 2.0) au fonctionnement équivalent.
> Le backend utilise l'API S3 standard : changer de serveur S3 ne touche pas le code applicatif.

## Premier lancement

Depuis la racine du dépôt :

```bash
cp devops/docker/.env.example devops/docker/.env   # puis changer les mots de passe
docker compose -f devops/docker/docker-compose.yml up -d
docker compose -f devops/docker/docker-compose.yml ps -a
```

Résultat attendu : `postgres`, `redis` et `rustfs` sont `healthy`, `rustfs-init` est `Exited (0)`.

> N'utilisez pas `up -d --wait` : Compose considère l'arrêt normal de `rustfs-init` comme un échec.

## Commandes utiles

```bash
# Raccourci (PowerShell : $f = "devops/docker/docker-compose.yml")
f=devops/docker/docker-compose.yml

docker compose -f $f logs -f postgres          # suivre les logs d'un service
docker compose -f $f stop                      # arrêter sans perdre les données
docker compose -f $f down                      # supprimer les conteneurs (données conservées)
docker compose -f $f down -v                   # ⚠️ supprimer aussi les volumes (données perdues)

docker compose -f $f exec postgres psql -U vm_app -d vehicle_marketplace   # console SQL
docker compose -f $f exec redis redis-cli ping                             # test Redis (PONG)
```

## Notes

- Le script `postgres/init/01-create-test-database.sh` crée la base `POSTGRES_TEST_DB`.
  Il ne s'exécute **qu'à la création du volume** : pour le rejouer, utiliser `down -v`.
- Le bucket est privé (accès anonyme refusé, HTTP 403) : les fichiers seront servis par des
  URL signées générées par le backend. `rustfs-init` peut être relancé sans risque.
- La console RustFS utilise les identifiants `RUSTFS_ACCESS_KEY` / `RUSTFS_SECRET_KEY`.
- Sous Windows, Docker Desktop nécessite WSL2, donc la virtualisation activée dans le BIOS.
