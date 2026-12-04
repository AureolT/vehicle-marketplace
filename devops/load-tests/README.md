# Tests de charge

Parcours publics (recherche, fiche, accueil) rejoués à débit constant avec [k6](https://grafana.com/docs/k6/),
contre l'API ou le site. Cibles, résultats et réglages : [`documentation/PERFORMANCES.md`](../../documentation/PERFORMANCES.md).

| Fichier | Rôle |
| --- | --- |
| `seed.sql` | Ajoute des propriétaires et des annonces publiées fictives (`@charge.invalid`), 2 000 par défaut |
| `public.js` | Scénario k6 : 45 % de recherches, 40 % de fiches, 10 % d'accueil, 5 % de villes ; une demande sur deux avec des dates |
| `cleanup.sql` | Retire tout ce que `seed.sql` a ajouté |

Les photos des annonces fictives n'existent pas dans le stockage : le test ne charge que les pages et les
réponses de l'API, pas les images.

## Sur la recette

Sur le serveur, dans le dossier de la recette (`/srv/dohoun/recette`, jamais la production), avec une copie de
ce dossier dans `~/load-tests` (`scp -r devops/load-tests <serveur>:`). k6 tourne dans un conteneur
branché sur le réseau `app` de la pile : les requêtes ne passent pas par Caddy, dont la limite par visiteur
(600 requêtes par minute) couperait le test.

```bash
docker compose exec -T postgres psql -U dohoun -d dohoun -v ON_ERROR_STOP=1 -v vehicles=2000 < ~/load-tests/seed.sql
```

```bash
docker run --rm -i --network dohoun-recette_app -e TARGET=api -e BASE_URL=http://api:4000 grafana/k6:2.4.0 run - < ~/load-tests/public.js
```

```bash
docker run --rm -i --network dohoun-recette_app -e TARGET=site -e BASE_URL=http://site:3000 grafana/k6:2.4.0 run - < ~/load-tests/public.js
```

```bash
docker compose exec -T postgres psql -U dohoun -d dohoun -v ON_ERROR_STOP=1 < ~/load-tests/cleanup.sql
```

Le réseau s'appelle `<projet>_app` : `dohoun-recette_app` pour la recette (`COMPOSE_PROJECT_NAME` de son `.env`).
Variables du scénario : `TARGET` (`api` ou `site`), `BASE_URL`, `RATE` (requêtes par seconde, 50) et
`DURATION` (`2m`). k6 sort en erreur si un seuil est dépassé : plus de 1 % d'échecs, ou un 95e centile au-delà de
300 ms (API) ou de 1 s (site) pour la recherche, la fiche ou l'accueil.

## Sur un poste

Avec la base de développement, l'API compilée (`pnpm --filter backend build`, puis
`node --env-file=.env dist/main.js`) et le site compilé (`next build` puis `next start`) : un serveur de
développement est bien plus lent et fausse les mesures.

```bash
docker exec -i vm-postgres psql -U vm_app -d vehicle_marketplace -v ON_ERROR_STOP=1 -v vehicles=2000 < seed.sql
```

```bash
docker run --rm -i --network host -e TARGET=api grafana/k6:2.4.0 run - < public.js
```

Puis `cleanup.sql` de la même façon.
