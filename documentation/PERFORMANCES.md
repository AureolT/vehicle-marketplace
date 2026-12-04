# Performances

Tâche 10.8 de [`MISE_EN_PRODUCTION.md`](MISE_EN_PRODUCTION.md). Cibles retenues en 10.0 :

| Mesure | Cible |
| --- | --- |
| API : recherche et fiche d'un véhicule | 95e centile sous **300 ms** à **50 requêtes par seconde** |
| Site sur un téléphone moyen en 4G (accueil, recherche, fiche) | Page affichée (LCP) en moins de **2,5 s**, score Lighthouse mobile d'au moins **90** |

Outils :

- tests de charge : k6, scénario et données dans [`devops/load-tests`](../devops/load-tests/README.md) ;
- budgets mobiles : `pnpm --filter e2e lighthouse <adresse du site>` ([`e2e/scripts/lighthouse.ts`](../e2e/scripts/lighthouse.ts)) ;
- poids des pages : plafond de 300 Ko hors photos vérifié à chaque passage des tests du navigateur
  ([`RECHERCHE.md`](RECHERCHE.md#sur-mobile)).

## Tests de charge

Scénario `public.js` à débit constant pendant 2 minutes : 45 % de recherches (Cotonou une fois sur deux,
tri, page 1 à 3, catégorie ou boîte automatique parfois), 40 % de fiches, 10 % d'accueil, 5 % de villes.
Une demande sur deux porte des dates, ce qui oblige l'API à vérifier la disponibilité de chaque véhicule.
Les annonces viennent de `seed.sql` : 60 % à Cotonou, un tiers avec des indisponibilités.

### API

Mesures sur un poste (4 cœurs, WSL), API compilée et PostgreSQL de développement, 50 requêtes par seconde :

| Annonces publiées | Recherche (p95) | Fiche (p95) | Accueil (p95) | Échecs |
| --- | --- | --- | --- | --- |
| 2 000 | 15 ms | 9 ms | 15 ms | 0 |
| 10 000 | 42 ms | 10 ms | 39 ms | 0 |
| 20 000 | 637 ms | 207 ms | 404 ms | — |

La cible est tenue avec une large marge jusqu'à 10 000 annonces, dix fois plus que la bêta n'en
comptera. Au-delà, la recherche à Cotonou sans autre filtre parcourt toutes les annonces de la ville
(voir ci-dessous) : à surveiller si le catalogue dépasse quelques milliers d'annonces par ville.

### Index

Plans d'exécution (`EXPLAIN ANALYZE`) relus sur les requêtes du scénario, avec 10 000 annonces :

- la recherche passe par `vehicles_status_city_id_idx` (annonces publiées d'une ville) ;
- la vérification des dates teste chaque véhicule par `vehicle_unavailabilities_vehicle_id_starts_on_idx` (`NOT EXISTS`) ;
- la fiche et ses photos passent par les clés primaires et `vehicle_photos_vehicle_id_position_key` ;
- les seuls parcours complets portent sur Cotonou (60 % des annonces, où un parcours de la table coûte
  moins cher qu'un index) et sur la petite table des indisponibilités.

**Aucun index ajouté** : les index existants suffisent. Le compte du nombre de résultats (pagination) double
le travail de la recherche ; c'est la première piste si la recherche ralentit.

### Site

Pages rendues par le serveur du site, qui interroge l'API (même poste, 50 requêtes par seconde) :

| Réglage | Recherche (p95) | Fiche (p95) | Accueil (p95) |
| --- | --- | --- | --- |
| Sans cache | 1,27 s | 1,2 s | 0,8 s |
| Cache de toutes les réponses | médianes meilleures, mais 99e centile de 4 à 5 s | | |
| Cache des réponses sans dates (retenu) | 421 ms | 571 ms | 185 ms |

À 20 requêtes par seconde, tous les 95e centiles du site restent sous 70 ms. Seuil du scénario pour le site :
1 s au 95e centile (rendu serveur, hors réseau du visiteur).

## Cache des pages publiques

Le site garde un court moment les réponses de l'API qui sont les mêmes pour tous les visiteurs
([`frontend/src/lib/api/public-data.ts`](../frontend/src/lib/api/public-data.ts), `'use cache'` de Next.js) :

| Données | Servies telles quelles | Retirées après |
| --- | --- | --- |
| Liste des villes | 5 min | 1 h |
| Recherche sans dates (accueil, parcours d'une ville) | 30 s | 2 min |
| Fiche sans dates, profil public | 1 min | 5 min |
| Calendrier de disponibilité de la fiche | 30 s | 2 min |

Passé le premier délai, la réponse gardée est encore servie une fois et rafraîchie en arrière-plan.
Conséquences acceptées : une annonce publiée, modifiée ou retirée peut apparaître avec jusqu'à une minute
de retard ; un calendrier peut montrer une date prise depuis moins de 30 s, mais la demande de réservation
est toujours vérifiée par l'API.

Ne sont **jamais gardées** :

- les recherches et les fiches **avec dates** : prix et disponibilité propres à la demande, presque jamais
  réutilisés (les garder allongeait la traîne des temps de réponse) ;
- les erreurs 5xx et une API injoignable : la page affiche son repli habituel ;
- tout ce qui dépend du visiteur connecté (aucun cookie n'est envoyé à l'API pour ces données).

## Site sur mobile

Mesures Lighthouse 13 (profil mobile : téléphone moyen, 4G lente, processeur ralenti 4 fois), médiane de
trois mesures, site compilé sur le même poste que l'API, 10 000 annonces dont des photos réelles :

| Page | Avant | Après (LCP) | Après (score) |
| --- | --- | --- | --- |
| Accueil | score 57 à 84, décalage 0,30 à l'arrivée des « Nouveautés » | 1,4 à 1,5 s | 87 à 94 |
| Recherche | — | 1,4 s | 87 à 93 |
| Fiche | LCP 4,5 à 5,5 s (photo de 535 Ko) | 2,34 à 2,37 s | 88 à 92 |

Bilan : **page affichée en moins de 2,5 s partout** ; **score à la limite de 90**, selon la mesure. Accessibilité
et bonnes pratiques : 98 à 100 ; décalage de mise en page : 0.

Corrections :

- **emplacements réservés** pendant le chargement (« Nouveautés à Cotonou », résultats de recherche,
  fiche) : la page ne bouge plus quand le contenu arrive (décalage 0) ;
- **photos d'annonce réduites à 960 px**, qualité 0,75, dans le navigateur avant l'envoi
  ([`image-compression.ts`](../frontend/src/lib/image-compression.ts)) : 60 à 100 Ko au lieu de 300 à
  600 Ko à 2 000 px, assez pour un écran de téléphone (environ 720 pixels réels de large). À 1 080 px, la
  fiche s'affichait en 2,8 s. Les photos d'état des lieux et de vérification gardent 2 000 px : elles servent
  de preuve. Les photos envoyées avant ce changement restent à 2 000 px.

Le reste du score tient au **temps de blocage** : environ 400 ms (processeur ralenti) pour démarrer React et
Next.js (150 Ko de scripts compressés), presque sans code propre aux pages. Il varie de 250 à 700 ms d'une
mesure à l'autre sur un poste chargé : d'où la médiane de trois mesures, et une vérification à refaire sur la
recette depuis une autre machine. Le réduire nettement demanderait d'alléger le démarrage du site
lui-même (moins de composants interactifs au chargement), au-delà de cette tâche.

Essayé puis écarté : placer la feuille de styles dans la page (`experimental.inlineCss` de Next.js, 7 Ko
compressés). Le premier affichage passe de 1,4 à 0,7–0,85 s, mais le démarrage de React tombe alors après
lui et compte dans le temps de blocage : score de la fiche de 80 à 84 (contre 88 à 92 sans), sans gain sur
son LCP. L'accueil et la recherche s'affichaient déjà en 1,4 s.

Méthode : le ralentissement est réellement appliqué au navigateur (`--throttling-method=devtools`).
L'estimation par défaut de Lighthouse et de PageSpeed Insights (`simulate`) suit mal l'envoi en flux des
pages : elle compte la photo de la fiche vers 3,1 s alors qu'elle arrive à 2,4 s. Elle reste disponible avec
`LIGHTHOUSE_THROTTLING=simulate`.

Le score SEO (58 à 66) est bas pendant la bêta seulement : les pages sont volontairement exclues des moteurs
de recherche ([`BETA.md`](BETA.md)).

### Sur la recette

```bash
pnpm --filter e2e lighthouse https://recette.exemple.bj
```

Le script mesure l'accueil, la recherche à Cotonou et la plus récente des annonces de Cotonou, et sort en
erreur si un score est sous 90 ou un LCP au-delà de 2,5 s. Variables : `LIGHTHOUSE_RUNS` (3),
`LIGHTHOUSE_THROTTLING` (`devtools`). Sur la recette, le mesurer avec de vraies annonces et leurs photos,
pas avec celles de `seed.sql`, qui n'en ont pas.
