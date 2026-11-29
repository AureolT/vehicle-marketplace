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
`startsOn`, `endsOn` (et `withDriver=true` pour une annonce « au choix »), le prix total des dates ; si le
préavis ou les durées de l'annonce ne les permettent pas, la réponse l'explique (400).

## Ce qui n'est jamais public

| Information | Montrée à la place |
|---|---|
| Nom complet du propriétaire | Prénom et initiale (« Koffi Z. »), avec le badge « Identité vérifiée » ; pour une agence, son nom et le badge « Agence vérifiée » |
| Immatriculation | Rien (donnée au locataire d'une réservation confirmée) |
| Adresse exacte | Ville et quartier |
| Identifiants des comptes et de l'agence | Rien |
| Notes des indisponibilités | Seulement les dates bloquées (`GET /vehicles/{id}/availability`) |
