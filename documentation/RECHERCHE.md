# Recherche et fiche publique des annonces

Ce que voit une personne **sans compte** qui cherche un véhicule. Les annonces elles-mêmes sont décrites dans
[`VEHICULES.md`](VEHICULES.md). Détail des paramètres dans Swagger (groupe « Annonces publiques »).

## Annonces visibles

Une annonce n'apparaît que si elle est **publiée** et que son propriétaire est en règle : compte actif pour un
particulier, agence **vérifiée** pour une agence. Une annonce suspendue, archivée, en brouillon ou en
vérification, ou celle d'un compte suspendu ou d'une agence suspendue, n'apparaît nulle part.

## Recherche : `GET /api/v1/listings`

| Paramètre | Rôle |
|---|---|
| `city` | Obligatoire : identifiant lisible de la ville (`cotonou`), voir `GET /cities` |
| `startsOn`, `endsOn` | Facultatifs, ensemble : premier et dernier jour de location (90 jours au plus, à partir d'aujourd'hui) |
| `category` | Une ou plusieurs catégories, séparées par des virgules (`SUV,FOUR_BY_FOUR`) |
| `transmission` | `MANUAL` ou `AUTOMATIC` |
| `minSeats` | Nombre de places minimal |
| `driver` | `with` (avec chauffeur) ou `without` (sans) ; une annonce « au choix » répond aux deux |
| `maxDailyPrice` | Budget maximal par jour, en FCFA |
| `sort` | `price_asc` (par défaut), `price_desc` ou `recent` |
| `page` | 20 résultats par page, 50 pages au plus |

**Avec des dates**, seuls restent les véhicules :

- sans indisponibilité qui chevauche ces dates ;
- dont le **préavis** permet de commencer ce jour-là ;
- dont la **durée minimale et maximale** de location encadre la durée demandée.

Chaque résultat indique alors le **prix total** des dates (réductions comprises, chauffeur compris si l'annonce
l'impose ou si `driver=with`), la caution restant à part. La recherche s'appuie sur PostgreSQL et ses index
(statut et ville des annonces, dates des indisponibilités).

## Fiche : `GET /api/v1/listings/{id}`

Toutes les informations publiques de l'annonce : photos (grand format et miniature), caractéristiques, ville et
quartier, tarifs et réductions, caution, kilométrage, chauffeur, durées de location et préavis. Avec
`startsOn`, `endsOn` (et `withDriver=true` pour une annonce « au choix »), le prix total des dates et
`available` (aucune indisponibilité ni réservation acceptée sur la période) ; si le préavis ou les durées de
l'annonce ne les permettent pas, la réponse l'explique (400).

## Ce qui n'est jamais public

| Information | Montrée à la place |
|---|---|
| Nom complet du propriétaire | Prénom et initiale (« Koffi Z. »), avec le badge « Identité vérifiée » ; pour une agence, son nom et le badge « Agence vérifiée » |
| Immatriculation | Rien (donnée au locataire d'une réservation confirmée) |
| Adresse exacte | Ville et quartier |
| Identifiants des comptes et de l'agence | Rien |
| Notes des indisponibilités | Seulement les dates bloquées (`GET /vehicles/{id}/availability`) |

## Écrans publics du site

Pages accessibles sans compte, rendues côté serveur (Next.js) pour s'afficher vite sur mobile et être
référencées. Les paramètres de l'adresse sont en français ; une valeur inconnue est ignorée plutôt que de
produire une erreur.

| Écran | Adresse | Contenu |
|---|---|---|
| Accueil | `/` | Formulaire de recherche (ville, dates, chauffeur), engagements de confiance, étapes, trois dernières annonces de Cotonou, lien « Mettre mon véhicule en location » |
| Recherche | `/recherche?ville=cotonou&debut=…&fin=…` | Filtres, résultats (miniature, lieu, prix par jour, prix total des dates, propriétaire vérifié), tri, pages |
| Fiche | `/vehicules/<id>?debut=…&fin=…` | Photos, caractéristiques, conditions, dates déjà prises, encadré « Prix et réservation » |

Paramètres de `/recherche` : `ville`, `debut` et `fin` (AAAA-MM-JJ), `chauffeur` (`avec` ou `sans`),
`categorie` (répétable), `boite` (`auto` ou `manuelle`), `places`, `budget`, `tri` (`prix`, `prix-desc`,
`recent`), `page`. Le lien d'un résultat garde les dates choisies jusqu'à la fiche.

- L'encadré de la fiche calcule le prix des dates (réductions, chauffeur si coché, caution à part) avec le
  calcul de l'API ; si le préavis ou les durées de l'annonce ne permettent pas ces dates, il l'explique.
- « Demander à réserver » reste désactivé jusqu'au module réservations (phase 5).
- Une annonce introuvable ou non visible affiche la page 404 ; sur la recherche, une API indisponible
  affiche « La recherche est momentanément indisponible » sans casser la page.

## Sur mobile

Le parcours du visiteur est rejoué sur un téléphone simulé (Pixel 7, `e2e/tests/vehicle.spec.ts`) :

- aucune page publique ne défile en largeur ;
- première visite sans cache : environ **180 Ko** transférés hors photos (dont 150 Ko de scripts
  compressés), avec un plafond de 300 Ko vérifié par le test (`e2e/support/mobile.ts`) ;
- accueil et recherche ne chargent que des **miniatures** (480 px), en chargement différé ; la fiche charge
  une seule photo en grand format, la principale, en priorité, et des miniatures pour les autres ;
- photos servies avec un cache d'un an : une photo déjà vue n'est plus téléchargée ;
- photos d'annonce réduites à 960 px avant l'envoi : la fiche s'affiche en moins de 2,5 s en 4G lente.

Budgets Lighthouse, tests de charge et cache des pages publiques : [`PERFORMANCES.md`](PERFORMANCES.md).
