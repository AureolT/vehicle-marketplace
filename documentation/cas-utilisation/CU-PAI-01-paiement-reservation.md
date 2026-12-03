# CU-PAI-01 — Paiement d'une réservation acceptée

Le propriétaire ou l'agence a accepté la demande (voir [CU-RES-02](CU-RES-02-reponse-demande.md)). Le locataire paie la totalité, prix de la location et caution, avant le délai de paiement. Le paiement confirme la réservation. Les règles d'argent sont dans [`PAIEMENTS.md`](../PAIEMENTS.md).

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-PAI-01 |
| Acteur principal | Le locataire |
| Acteurs secondaires | L'agrégateur de paiement (FeexPay) ; le propriétaire, ou le titulaire et les gérants de l'agence (prévenus) |
| Objectif | Payer la réservation au montant figé, par Mobile Money ou par carte, et la voir confirmée |
| Déclencheur | « Payer » sur la réservation acceptée, depuis « Mes réservations » ou l'e-mail d'acceptation |
| Préconditions | Réservation Acceptée (`ACCEPTED`), délai de paiement (`payBy`) pas encore atteint |
| Résultat attendu | Paiement réussi enregistré, réservation Confirmée (`CONFIRMED`), fonds conservés par la plateforme, les deux parties prévenues |
| Résultat minimal en cas d'échec | La réservation reste Acceptée ; le locataire voit pourquoi et peut réessayer jusqu'au délai ; rien n'est débité deux fois |

## Parcours

```mermaid
flowchart LR
    A[Réservation acceptée<br/>à payer avant l'échéance] --> B{Moyen de paiement}
    B -- Mobile Money --> C[Réseau et numéro<br/>demande envoyée]
    C --> D[Confirmation sur le téléphone<br/>code secret]
    B -- carte --> E[Page de paiement<br/>de l'agrégateur, 3-D Secure]
    D --> F{Résultat confirmé<br/>auprès de l'agrégateur}
    E --> F
    F -- réussi, délai respecté --> G[Réservation confirmée]
    F -- échoué --> H[Raison affichée<br/>nouvel essai possible]
    H --> B
    F -- réussi, réservation expirée<br/>ou déjà payée --> I[Remboursement automatique<br/>CU-PAI-02]
```

## Scénario principal : Mobile Money

Exemple : Rodrigue a demandé le Toyota RAV4 de « Cotonou Auto Location » du 12 au 18 décembre. L'agence accepte le 5 décembre à 11 h 30 ; il doit payer avant 23 h 30.

1. Rodrigue ouvre la réservation et clique sur « Payer 257 500 FCFA ».
2. Le système affiche le récapitulatif : prix de la location (157 500 FCFA), caution conservée par la plateforme et rendue après l'état des lieux de retour (100 000 FCFA), frais de paiement s'ils sont à sa charge (voir « Frais » plus bas), total, et l'heure limite.
3. Il choisit « MTN Mobile Money ». Le numéro vérifié de son compte est proposé ; il peut en saisir un autre (indicatif +229).
4. Il clique sur « Payer ». Le serveur recalcule le montant à partir du prix figé, enregistre une tentative de paiement En cours et l'envoie à l'agrégateur.
5. L'écran « Confirmez sur votre téléphone » montre le numéro masqué (01 97 •• •• 00) et se met à jour tout seul.
6. Rodrigue reçoit le message MTN, vérifie le montant et tape son code secret.
7. L'agrégateur prévient le serveur. Le serveur ne se fie pas à ce message : il **redemande l'état du paiement à l'agrégateur**, puis enregistre le paiement réussi.
8. Dans la même opération, la réservation passe d'Acceptée à Confirmée, à condition qu'elle soit toujours Acceptée et que le délai soit respecté (voir « Délai de paiement »). Les mouvements d'argent sont inscrits au journal (paiement reçu, caution conservée).
9. Rodrigue voit « Réservation confirmée » avec les étapes du jour du départ. Le titulaire et les gérants de l'agence reçoivent une notification et un e-mail « Réservation payée ».

## Variantes

**A. Paiement par carte** (étape 3)

1. Rodrigue choisit « Carte bancaire » (Visa ou Mastercard).
2. Le serveur crée la tentative et obtient de l'agrégateur une adresse de paiement ; le navigateur y est redirigé.
3. Rodrigue saisit sa carte sur la page de l'agrégateur et valide le contrôle 3-D Secure de sa banque.
4. Il revient sur la réservation. Le résultat indiqué dans l'adresse de retour n'est **jamais** pris en compte : l'écran attend l'état confirmé par le serveur, comme à l'étape 7.

Le paiement par carte s'affiche seulement s'il est activé (réglage `PAYMENT_CARD_ENABLED`, voir [`PAIEMENTS.md`](../PAIEMENTS.md)) : l'agrégateur doit d'abord valider le dossier de la boutique.

**B. Moov Money ou Celtiis Cash** : comme le scénario principal, avec le réseau choisi.

**C. Le locataire quitte l'écran d'attente**

Le paiement continue. En rouvrant la réservation, il retrouve la tentative en cours ou son résultat. Si le message de l'agrégateur ne vient pas, le serveur redemande l'état lui-même à intervalles réguliers jusqu'à un résultat.

**D. Paiement refusé ou abandonné**

Code secret erroné, solde insuffisant, plafond journalier atteint, demande refusée sur le téléphone, délai de confirmation dépassé ou carte refusée : la tentative passe à Échouée avec la raison traduite en clair. La réservation reste Acceptée ; le locataire peut réessayer, avec le même moyen ou un autre, jusqu'au délai de paiement.

## Délai de paiement

- Le délai (`payBy`) est fixé à l'acceptation : 12 h après l'accord, jamais après le début du jour de départ.
- Un paiement ne peut être **lancé** qu'avant le délai.
- Un paiement lancé avant le délai mais confirmé juste après (le locataire tape son code à la dernière minute) est accepté s'il réussit dans les **15 minutes** qui suivent le lancement (réglage `PAYMENT_GRACE_MINUTES`). Pendant ce temps, l'expiration de la réservation attend le résultat.
- Le passage à Confirmée et l'expiration sont des changements d'état conditionnels : **un seul des deux** peut aboutir. Si l'expiration l'emporte, le paiement réussi est remboursé en totalité, automatiquement ([CU-PAI-02](CU-PAI-02-remboursement.md)).

## Frais

**Mobile Money** : les frais de l'agrégateur (1,5 % d'après sa grille) sont pris en charge **selon un réglage**, qu'on peut changer sans toucher au code :

| Réglage `PAYMENT_FEES_PAID_BY` | Ce que paie le locataire | Ce que reçoit le bénéficiaire |
| --- | --- | --- |
| `PLATFORM` (au lancement) | Prix de la location et caution | Inchangé : la plateforme paie les frais sur sa commission |
| `RENTER` | Prix, caution et frais de paiement, affichés sur une ligne à part avant de payer | Inchangé |

**Carte** : FeexPay ajoute lui-même ses frais (3,5 % pour une carte de la zone UEMOA, 3,9 % ailleurs) sur sa page de paiement ; ils sont donc payés par le locataire, quel que soit le réglage. L'écran le dit avant la redirection (« FeexPay ajoute 3,5 à 3,9 % de frais de carte »).

Les taux et la règle appliquée sont **figés sur chaque tentative de paiement**, comme le prix l'est sur la réservation : changer le réglage ne modifie jamais un paiement déjà lancé.

## Cas d'erreur et exceptions

| Étape | Situation | Réponse du système |
| --- | --- | --- |
| 1 | Réservation pas (ou plus) Acceptée : en attente, refusée, annulée, expirée, déjà payée | Statut actuel affiché, API 409 |
| 1 | Délai de paiement dépassé | « Le délai de paiement est passé », API 409 ; l'expiration libère les dates |
| 1 | Compte qui n'est pas le locataire de la réservation | API 404 |
| 3 | Numéro invalide ou d'un autre pays | Message sous le champ, API 400 |
| 3 | Montant au-dessus du plafond d'un paiement Mobile Money (2 000 000 FCFA, réglage) | Mobile Money indisponible pour ce montant, la carte est proposée ; API 422 |
| 4 | Une tentative est déjà en cours sur la réservation | Pas de deuxième demande : l'écran d'attente de la tentative en cours s'affiche |
| 4 | Clic répété ou requête renvoyée (réseau) | Clé d'idempotence : une seule tentative créée ; la clé de la tentative est aussi envoyée à l'agrégateur (`Idempotency-Key`), qui ne crée pas de second paiement si l'envoi est répété |
| 4 | Agrégateur ou réseau indisponible | « Le service Mobile Money ne répond pas, réessayez ou changez de moyen de paiement », API 503 ; aucune tentative en cours ne reste bloquée |
| 7 | Message de l'agrégateur non signé, mal signé, trop ancien (plus de 5 minutes), déjà reçu, ou venant de la recette en production | Refusé (401) ou ignoré ; même un message valide ne fait que déclencher la vérification : seul l'état redemandé à l'agrégateur compte |
| 7 | Montant ou devise reçus différents du montant attendu | Paiement mis de côté pour l'opératrice, réservation non confirmée, alerte dans les journaux |
| 8 | Paiement réussi alors que la réservation a expiré, a été annulée ou est déjà payée | Remboursement automatique de la totalité ([CU-PAI-02](CU-PAI-02-remboursement.md)) ; le locataire est prévenu |

## Règles métier et sécurité

- Le montant est **toujours calculé par le serveur** à partir du prix figé de la réservation ; le navigateur n'envoie jamais de montant.
- Tous les montants sont des entiers en francs CFA (XOF).
- Un seul paiement réussi par réservation (contrainte d'unicité en base) ; une seule tentative en cours à la fois.
- Le résultat d'un paiement vient de l'agrégateur, interrogé par le serveur ; ni l'adresse de retour du navigateur, ni le seul message reçu ne suffisent.
- L'agrégateur est caché derrière une interface (réglage `PAYMENT_PROVIDER`) : un fournisseur de développement simule les paiements en local et dans les tests, l'adaptateur FeexPay sert en recette et en production. Changer d'agrégateur ne touche pas aux règles.
- Les clés de l'agrégateur restent dans la configuration du serveur, jamais dans le code ni dans les journaux.
- Les numéros de téléphone sont masqués dans les écrans d'attente et les listes.
- Les rappels « Paiement attendu » restent dans l'application et par e-mail, jamais par SMS.

**Journal d'audit** : chaque tentative (moyen, réseau, numéro masqué, montant, règle de frais), son résultat, et la confirmation de la réservation.

## Critères d'acceptation

Vérifiés à la clôture de la phase 6 (tâche 6.8). API : `backend/test/bookings-payment.e2e-spec.ts`, `payment-provider.e2e-spec.ts` (webhook signé) et `openapi.e2e-spec.ts` ; écrans : `frontend/src/app/compte/reservations/[id]/paiement/pay-booking.test.tsx` ; parcours dans le navigateur (Mobile Money et carte) : `e2e/tests/payment.spec.ts`.

- [x] Un locataire paie par Mobile Money une réservation acceptée : paiement réussi enregistré au montant figé, réservation Confirmée, mouvements inscrits au journal, les deux parties prévenues dans l'application et par e-mail.
- [x] Le paiement par carte confirme la réservation seulement après l'état confirmé par le serveur, jamais d'après l'adresse de retour.
- [x] Le montant payé est celui du prix figé et de la caution, plus les frais Mobile Money seulement si le réglage les met à la charge du locataire ; les frais de carte ajoutés par FeexPay sont annoncés avant la redirection ; le corps de la requête n'accepte aucun montant.
- [x] Changer le réglage des frais ne modifie pas une tentative déjà lancée.
- [x] Un paiement échoué laisse la réservation Acceptée, affiche sa raison et permet un nouvel essai avant le délai.
- [x] Un paiement ne peut pas être lancé après le délai (409) ; un paiement lancé avant et réussi dans les 15 minutes confirme la réservation.
- [x] Un paiement et une expiration simultanés n'aboutissent pas tous les deux ; un paiement réussi sur une réservation expirée, annulée ou déjà payée est remboursé en totalité.
- [x] Deux clics, ou une requête renvoyée, ne créent qu'une tentative ; deux messages de l'agrégateur ne confirment qu'une fois.
- [x] Un message de l'agrégateur mal signé est refusé ; un message dont l'état n'est pas confirmé par la route d'état de l'agrégateur est sans effet.
- [x] Un compte qui n'est pas le locataire reçoit 404.
- [x] Toutes les routes utilisées sont documentées dans Swagger.
