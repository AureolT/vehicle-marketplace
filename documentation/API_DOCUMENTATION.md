# Documentation de l'API

La référence des routes est la spécification **OpenAPI 3** générée par le backend.
Ce document décrit les conventions communes ; il ne recopie pas les routes.

## Où trouver la documentation

| Ressource                | URL (développement)                    |
|--------------------------|----------------------------------------|
| Interface Swagger        | http://localhost:4000/api/docs         |
| Spécification JSON       | http://localhost:4000/api/docs-json    |
| Spécification YAML       | http://localhost:4000/api/docs-yaml    |

Export hors serveur : `pnpm --filter backend openapi:export` écrit `backend/openapi.json`
(produit aussi par la CI comme artefact ; le frontend peut en générer ses types).

Activation : variable `SWAGGER_ENABLED`, activée par défaut en développement et en test,
désactivée par défaut en production.

## Versionnement

- Toutes les routes sont servies sous `/api/v{n}/…` ; version actuelle : **v1**.
- Une rupture de contrat (champ supprimé ou renommé, changement de type, changement de sens)
  passe par une nouvelle version ; l'ancienne reste disponible le temps de la migration.
- Ajouter un champ facultatif en réponse ou un paramètre facultatif n'est pas une rupture.

## Format des échanges

- JSON en UTF-8 (`Content-Type: application/json`).
- Noms de champs en `camelCase`.
- Dates en ISO 8601 UTC (`2026-11-24T14:02:47Z`).
- Montants en **unités mineures entières** avec leur devise (`{ "amount": 25000, "currency": "XOF" }`),
  jamais en nombre à virgule.
- Identifiants opaques (chaînes) : le client ne doit pas en déduire d'information.

## Erreurs

Toutes les erreurs suivent le composant `ErrorResponse` de la spécification :

```json
{
  "statusCode": 404,
  "error": "Not Found",
  "message": "Ressource introuvable"
}
```

`message` est une chaîne, ou une liste de chaînes pour les erreurs de validation.

| Code | Signification                                      |
|------|----------------------------------------------------|
| 400  | Requête mal formée                                  |
| 401  | Authentification absente ou invalide                |
| 403  | Authentifié mais non autorisé (rôle, propriété)     |
| 404  | Ressource introuvable                               |
| 409  | Conflit avec l'état actuel (ex. créneau déjà réservé) |
| 422  | Données valides en forme mais refusées par une règle métier |
| 429  | Trop de requêtes                                    |
| 500  | Erreur interne (aucun détail technique n'est renvoyé) |
| 503  | Service ou dépendance indisponible                  |

Les réponses publiques ne contiennent jamais de détail technique (pile d'appels, hôte, requête SQL) :
ces informations restent dans les logs serveur.

## Pagination

Les listes sont paginées par curseur :

- Requête : `?limit=20&cursor=<curseur opaque>` (`limit` entre 1 et 100, 20 par défaut).
- Réponse : `{ "data": [...], "nextCursor": "<curseur>" | null }`.

Le curseur est opaque et stable même si des éléments sont ajoutés pendant le parcours.

Exceptions paginées par numéro de page, parce que leur tri n'est pas chronologique ou que l'écran affiche un
total : recherche publique, demandes reçues (`GET /bookings/received`) et missions des chauffeurs
(`GET /bookings/missions`) — requête `?page=1`, réponse
`{ "data": [...], "page": 1, "pageSize": 20, "total": 42 }`.

## Authentification

Les routes protégées (à partir de la phase 1) exigent un jeton Bearer :
`Authorization: Bearer <jeton>`. Chaque route indique dans Swagger les rôles autorisés
(locataire, propriétaire, agence, admin).

## Règles de documentation (backend)

- Chaque contrôleur a un `@ApiTags`, chaque route un `@ApiOperation` avec un résumé en français
  et toutes ses réponses possibles (succès et erreurs).
- Les schémas de requête et de réponse sont écrits en **Zod** et publiés tels quels dans la
  spécification (`standardSchema`), sans duplication manuelle.
- Les erreurs se documentent avec `@ApiErrorResponses(400, 404, …)`, qui référence `ErrorResponse`.
- Paramètres de requête : `@Query({ schema })` avec un schéma Zod **sans** `.meta({ id })` ; un schéma nommé
  devient une référence que Swagger ne sait pas développer en paramètres (ils disparaîtraient de la documentation).
- Routes réservées à un rôle : `@Roles('ADMIN')` (contrôle d'accès, cookie et extension `x-required-roles` dans Swagger)
  et rôle rappelé dans la description de la route.
- Le test `test/openapi.e2e-spec.ts` échoue si une route enregistrée n'apparaît pas dans la
  spécification avec un résumé et au moins une réponse.
