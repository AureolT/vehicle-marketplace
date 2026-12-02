# FeexPay — notes d'intégration

Ce que l'adaptateur FeexPay (tâche 6.2) doit respecter, relevé le 3 décembre 2026 dans la documentation
officielle, version 2 de l'API ([docs.feexpay.me](https://docs.feexpay.me/), sections Payin, Statut des payins,
Payout, Statut des payouts, Collecte par carte, Webhook, Idempotence, Codes d'erreur et Sandbox). Les règles
métier sont dans [`PAIEMENTS.md`](PAIEMENTS.md) ; ce fichier ne décrit que l'agrégateur.

## Environnements

| | Recette (sandbox) | Production |
| --- | --- | --- |
| API | `https://sandbox-api.feexpay.me` | `https://api-v2.feexpay.me` |
| Tableau de bord | `https://sandbox-app.feexpay.me` | `https://app-v2.feexpay.me` |
| Clé | Préfixe `test_key_` | Préfixe `fp_`, après validation du dossier (KYC) |
| Argent réel | Non, aucun opérateur contacté | Oui |

- Chaque appel porte `Authorization: Bearer <clé privée>` ; l'identifiant public de la boutique va dans le
  champ `shop` du corps. La clé privée ne sort jamais du serveur.
- En production seulement : **liste blanche d'adresses IP obligatoire pour les virements** (sinon
  `ERR_IP_NOT_AUTHORIZED` ou 403 `IP_NOT_ALLOWED`), virements activés par le support
  (`ERR_PAYOUT_NOT_ENABLED` sinon), carte ouverte après validation du dossier « carte » (KYB).
- Réglages prévus : `FEEXPAY_API_URL`, `FEEXPAY_API_KEY`, `FEEXPAY_SHOP_ID`, `FEEXPAY_WEBHOOK_SECRET`.

## Encaisser par Mobile Money (payin)

`POST /api/transactions/public/requesttopay/{canal}` avec `mtn`, `moov` ou `celtiis_bj` pour le Bénin.

| Champ | Règle |
| --- | --- |
| `phoneNumber` | Indicatif compris : `229` + `01` + 8 chiffres (13 chiffres) |
| `amount` | Entier ; 100 à 2 000 000 XOF en production (10 à 1 000 000 en sandbox) |
| `shop` | Identifiant public de la boutique |
| `description` | Facultatif, sans caractères spéciaux, 40 caractères au plus |
| `callback_info` | Facultatif, renvoyé tel quel (chaîne, nombre ou objet JSON) : on y met l'identifiant de notre tentative |
| `first_name`, `last_name` | Facultatifs |

Réponse : `reference` (à conserver), `status` (`PENDING`, ou déjà final selon le canal), `amount`.
**En production, MTN répond toujours `PENDING`** : le résultat arrive ensuite (webhook ou route d'état).

## Encaisser par carte

`POST /api/transactions/public/requesttopay/init` : `shop`, `amount` (chaîne), `currency` (`XOF`),
`first_name`, `last_name`, `email`, `phoneNumber`, `city`, `zip`, `country` (`BJ`), et en option
`description`, `callback_info`, `return_url`, `cancel_url`.

- Réponse : `reference`, `payment_url` (page FeexPay où le client saisit sa carte, avec 3-D Secure),
  `expires_at` (60 minutes) ; une session non payée à temps passe à `FAILED`.
- **Les frais de carte sont ajoutés au montant payé par le client** (3,5 % pour une carte de la zone UEMOA,
  3,9 % ailleurs, selon la zone choisie sur la page) ; la boutique reçoit le montant demandé.
- Retour du client : `<return_url>?ref=…&status=…`. Le statut de l'adresse **peut être modifié par le
  client** : il ne sert qu'à l'affichage, jamais à confirmer.
- En production, une partie des paiements par carte peut être retenue 180 jours (réserve contre les
  contestations), selon le profil de risque de la boutique.

## Verser (payout)

| Réseau | Route (`POST`) | Particularité |
| --- | --- | --- |
| MTN, Moov | `/api/payouts/public/transfer/global` | `network` : `MTN` ou `MOOV` |
| Celtiis | `/api/payouts/public/celtiis_bj` | |

Champs : `phoneNumber`, `amount` (50 minimum), `shop`, `motif` (obligatoire, 30 caractères au plus, sans
caractères spéciaux), `callback_info` en option.

- Le lancement répond toujours `PENDING` : **vérifier l'état est obligatoire** avant de considérer un
  virement terminé.
- Le solde de la boutique est débité du **montant plus les frais** ; le destinataire reçoit le montant exact.
- **Le solde est tenu par canal** (MTN, Moov, Celtiis, carte séparément) : un virement MTN puise dans le solde
  MTN. Sans solde suffisant : `400 Low Balance` ou `ERR_INSUFFICIENT_BALANCE`. Solde consultable par
  `GET /api/balance/public/getByShop/{shop}`.
- Un virement `FAILED` est recrédité automatiquement sur le solde.

## Connaître l'état

| Opération | Route (`GET`) |
| --- | --- |
| Paiement | `/api/transactions/public/single/status/{reference}` |
| Virement | `/api/payouts/status/public/{reference}` |

- États : `PENDING` (ou `IN PENDING STATE`), `SUCCESSFUL`, `FAILED` ; `reason` donne le motif d'un échec
  (par exemple `LOW_BALANCE_OR_PAYEE_LIMIT_REACHED_OR_NOT_ALLOWED`).
- Recherche possible par `?by=callback_info` (un seul mot, sans espace ; 409 `SEARCHKEY_AMBIGUOUS` si
  plusieurs résultats).

## Idempotence

En-tête `Idempotency-Key: <UUID>` sur les `POST` de paiement et de virement.

- Une clé par opération, **enregistrée avant le premier envoi** ; on la réutilise seulement pour renvoyer la
  même requête (coupure réseau, délai dépassé). La réponse d'origine est alors rejouée, sans nouvelle
  transaction.
- 409 `IDEMPOTENCY_IN_PROGRESS` : réessayer quelques secondes plus tard ; 422 `IDEMPOTENCY_PAYLOAD_MISMATCH` :
  ne pas réessayer.
- Une transaction refusée par l'opérateur reste attachée à sa clé : un nouvel essai demande une nouvelle clé
  (donc une nouvelle tentative chez nous).
- Une requête qui a échoué sur une erreur (validation, erreur serveur) ne consomme pas la clé.

## Webhook

`POST` JSON vers l'adresse configurée dans le tableau de bord, pour les événements `transaction.successful`,
`transaction.failed`, `payout.successful` et `payout.failed`. Rien n'est envoyé tant que l'état est
`PENDING`.

- Champs utiles : `reference`, `status`, `amount`, `callback_info`, `type` (`Paiement` ou `Payout`),
  `reason`, et `env` qui vaut `sandbox` en recette (à refuser en production).
- **Signature HMAC** (mode proposé par défaut, secret `fxp_whsec_…` propre à chaque adresse) : en-têtes
  `x-feexpay-timestamp`, `x-feexpay-delivery-id`, `x-feexpay-event` et `x-feexpay-signature` (`v1=<hex>`,
  deux valeurs séparées par une virgule pendant un renouvellement du secret). La signature est le
  HMAC-SHA256 hexadécimal de `{timestamp}.{delivery-id}.{corps brut}`. Refuser si l'heure s'écarte de plus de
  5 minutes, comparer en temps constant, calculer sur le **corps brut** (jamais sur le JSON relu).
- Vecteur de test officiel, à reprendre dans les tests unitaires : secret
  `fxp_whsec_test_9vQ2kXr7LmN4pT8wZ1yB6cD3fH5jK0sA`, timestamp `1762790400`, delivery-id
  `9b2f6c1e-4d7a-4b8e-a1c3-5e6f7a8b9c0d`, corps
  `{"reference":"1e636dff-6b81-499e-bf8b-64b4a07a02a8","status":"SUCCESSFUL","amount":250}` → signature
  `v1=eea4da5dab69a92b2daf07af713c0a474b7bcc1fdaf5b4bea38ff22b63300664`.
- Réponse attendue : 2xx en moins de 15 secondes (traitement long dans la file). Après un 429, un 5xx ou une
  erreur réseau, FeexPay renvoie le même `delivery-id` ; les autres 4xx (dont 401) sont définitifs.
- Webhook perdu : `GET /api/transactions/resend-webhook/{reference}` (états finaux seulement).
- Pour Dohoun, le webhook ne fait que **réveiller** le traitement : l'état est toujours redemandé par la route
  d'état avant d'agir, et chaque `delivery-id` n'est traité qu'une fois.

## Erreurs

Format : `{ "statusCode": …, "message": …, "code": … }` (`message` peut être un tableau pour une erreur de
validation). À traduire en clair pour l'utilisateur :

| Code | Signification pour Dohoun |
| --- | --- |
| `ERR_INVALID_PHONE_NUMBER`, `INVALID_PHONE_NUMBER` | Numéro refusé : message sous le champ |
| `ERR_INVALID_AMOUNT` | Montant hors limites (ne doit pas arriver : contrôlé avant l'envoi) |
| `ERR_NETWORK_UNAVAILABLE`, `NETWORK_UNAVAILABLE` (400 ou 503), 502 | Réseau indisponible : réessayer ou changer de moyen |
| `ERR_INSUFFICIENT_BALANCE`, `Low Balance` | Solde du canal insuffisant pour un virement : attente et alerte |
| `ERR_IP_NOT_AUTHORIZED`, `IP_NOT_ALLOWED`, `ERR_PAYOUT_NOT_ENABLED` | Configuration de la boutique : alerte, pas de nouvel essai automatique |
| `UNAUTHORIZED`, `API_KEY_BLOCKED`, `ERR_INVALID_API_KEY` | Clé invalide : alerte |
| `RATE_LIMIT_EXCEEDED` (429) | Réessayer plus tard |

## Sandbox : numéros et cartes de test

Le résultat dépend des **2 derniers chiffres du numéro** (paiement et virement) : `00` réussi, `01` échec
(solde insuffisant), `02` erreur 503, `03` échec après 5 à 8 s, `04` numéro invalide (400), `05` en attente
puis réussi (~20 s), `06` en attente puis échec. Tout autre numéro est refusé (`INVALID_SANDBOX_TEST_NUMBER`).
Exemples Bénin : MTN `22997000000`, Moov et Celtiis `2290197000000`.

Cartes : selon les 4 derniers chiffres, `0000` réussi, `0001` fonds insuffisants, `0002` erreur système,
`0003` carte expirée, `0004` échec 3-D Secure, `0005` en attente puis réussi, `0006` en attente puis échec.

Un virement de test doit être financé par un paiement du **même canal** (solde par canal). Le webhook de la
sandbox peut aussi être authentifié par un simple en-tête `Authorization` (`Bearer` ou `Basic`) au lieu de la
signature HMAC ; l'adaptateur vise la signature HMAC.

## Dans le code (tâche 6.2)

| Élément | Où |
| --- | --- |
| Interface commune (`PaymentProvider`), erreurs classées (`INVALID_PHONE`, `UNAVAILABLE`, `INSUFFICIENT_BALANCE`, `CONFIGURATION`, `REJECTED`) | `backend/src/payments/payment-provider.ts` |
| Adaptateur FeexPay (routes, `Idempotency-Key`, délai de 15 s, signature du webhook) | `backend/src/payments/feexpay.provider.ts` |
| Simulateur local (`PAYMENT_PROVIDER=development`), mêmes numéros de test que la recette FeexPay, résultat gardé dans Redis | `backend/src/payments/development.provider.ts` |
| Page de carte du simulateur (choix « Payer » ou « Refuser », puis retour sur le site) | `GET/POST /api/v1/payments/dev/checkout/{reference}`, 404 hors simulation |
| Webhook : signature vérifiée sur le corps brut, envoi enregistré une seule fois (`payment_webhook_deliveries`), puis vérification de l'état dans la file `payments` | `POST /api/v1/payments/webhooks/feexpay` |

Adresse à déclarer dans le tableau de bord FeexPay (menu Webhook, signature HMAC, événements
`transaction.*` et `payout.*`) : `https://<domaine du site>/api/v1/payments/webhooks/feexpay`. Le secret
`fxp_whsec_…` affiché à la création va dans `FEEXPAY_WEBHOOK_SECRET`.

Le simulateur n'envoie pas de webhook : comme en production quand un message se perd, le serveur redemande
l'état lui-même (file `payments`, balayage toutes les 2 minutes).
