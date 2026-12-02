# CU-RES-03 — Annulation et expiration d'une réservation

Une réservation peut s'arrêter avant le départ de trois façons : le locataire annule, le propriétaire ou l'agence annule, ou un délai expire sans action. Le système calcule ce qui revient à chacun selon la politique d'annulation de [`PAIEMENTS.md`](../PAIEMENTS.md) et libère les dates.

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-RES-03 |
| Acteurs principaux | Le locataire ; le propriétaire, ou le titulaire ou un gérant de l'agence ; le système (expirations) |
| Objectif | Arrêter une réservation proprement : dates libérées, montants justes, chacun prévenu |
| Déclencheur | « Annuler la réservation » côté locataire ou côté espace ; échéance de réponse (24 h) ou de paiement (12 h) atteinte |
| Préconditions | Réservation En attente, Acceptée ou Confirmée, avant le départ |
| Résultat attendu | Statut Annulée (`CANCELLED`, avec l'auteur) ou Expirée (`EXPIRED`), dates libérées, montants de remboursement et de retenue enregistrés |
| Résultat minimal en cas d'échec | La réservation garde son statut ; rien n'est remboursé deux fois |

## Statuts concernés

```mermaid
stateDiagram-v2
    [*] --> PENDING : demande
    PENDING --> ACCEPTED : acceptée
    PENDING --> DECLINED : refusée
    PENDING --> EXPIRED : pas de réponse sous 24 h
    PENDING --> CANCELLED : retirée par le locataire
    ACCEPTED --> CONFIRMED : payée (phase 6)
    ACCEPTED --> EXPIRED : pas de paiement sous 12 h
    ACCEPTED --> CANCELLED : annulée par l'une des parties
    CONFIRMED --> CANCELLED : annulée par l'une des parties
    CONFIRMED --> IN_PROGRESS : état des lieux de départ signé (phase 7)
```

Le **moment du départ** est le début du premier jour de location, à 00 h 00, heure du Bénin (location à la journée).

## Scénario 1 : le locataire annule plus de 48 h avant le départ

Exemple : Rodrigue a payé (réservation Confirmée) et annule le 5 décembre pour un départ le 12.

1. Dans « Mes réservations », il ouvre la réservation et clique sur « Annuler la réservation ».
2. Le système affiche la politique, ce qu'il récupère (prix de la location et caution, en totalité) et une raison facultative (« Mes plans ont changé », « J'ai trouvé un autre véhicule », « Problème avec le propriétaire », « Autre raison »).
3. Il clique sur « Confirmer l'annulation ».
4. La réservation passe au statut Annulée par le locataire, les dates sont libérées, le remboursement à effectuer est enregistré (le remboursement réel est exécuté par le module Paiements, phase 6).
5. Le propriétaire ou l'agence est prévenu dans l'application et par e-mail ; Rodrigue reçoit la confirmation.

## Scénario 2 : le locataire annule moins de 48 h avant le départ

Mêmes étapes ; l'écran prévient avant la confirmation que 50 % du prix de la location sont retenus.

| Exemple : prix de la location 157 500 FCFA, caution 100 000 FCFA | Montant |
| --- | --- |
| Rendu au locataire : caution + 50 % du prix | 178 750 FCFA |
| Retenu : 50 % du prix | 78 750 FCFA |
| Commission de la plateforme (10 % du montant retenu) | 7 875 FCFA |
| Versé au propriétaire ou à l'agence | 70 875 FCFA |

La moitié retenue est arrondie au franc inférieur en faveur du locataire ; tous les montants sont des entiers.

## Scénario 3 : annulation avant paiement

- **Demande en attente** : le locataire la retire à tout moment, sans frais (statut Annulée). Les destinataires sont prévenus.
- **Demande acceptée, non payée** : le locataire ou le propriétaire peut annuler, sans frais puisque rien n'a été payé. Les dates sont libérées.

## Scénario 4 : le propriétaire ou l'agence annule

1. Le propriétaire, le titulaire ou un gérant ouvre la réservation (Acceptée ou Confirmée) et clique sur « Annuler la réservation ».
2. Il doit choisir un motif (« Véhicule indisponible », « Panne ou accident », « Autre motif ») ; un commentaire facultatif reste interne.
3. La réservation passe au statut Annulée par le propriétaire. Le locataire est **remboursé en totalité** (prix et caution), les dates sont libérées.
4. Le locataire est prévenu (notification et e-mail) avec le motif et un lien vers des véhicules libres sur les mêmes dates.
5. Aucune pénalité n'est appliquée au propriétaire ; l'annulation est tracée pour que l'administration puisse suivre les annulations répétées (phase 9).

## Scénario 5 : expirations automatiques

| Échéance | Statut avant | Statut après | Prévenus |
| --- | --- | --- | --- |
| Pas de réponse au délai de réponse (24 h, ou début du jour de départ) | En attente | Expirée | Locataire (« Le propriétaire n'a pas répondu ») et destinataires |
| Pas de paiement au délai de paiement (12 h après l'accord, ou début du jour de départ) | Acceptée | Expirée, dates libérées | Locataire et propriétaire ou agence |

Chaque réservation programme sa propre échéance dans la file de traitement ; un contrôle régulier rattrape les échéances manquées (redémarrage du serveur, file indisponible). Traiter deux fois la même échéance ne change rien.

## Cas d'erreur et exceptions

| Situation | Réponse du système |
| --- | --- |
| Annulation après le moment du départ | Refusée, API 409 : un problème pendant la location relève d'un litige (phase 9) |
| Réservation déjà annulée, refusée ou expirée | Statut actuel affiché, API 409 |
| Annulation du propriétaire sans motif | Envoi bloqué, API 400 |
| Annulation par un compte sans droit sur la réservation | API 404 |
| Un chauffeur tente d'annuler | API 404 |
| Paiement reçu au même instant que l'expiration (phase 6) | Une seule des deux transitions est appliquée ; si l'expiration l'emporte, le paiement est remboursé en totalité |
| Annulation envoyée deux fois (double clic, réseau) | Une seule annulation, un seul remboursement enregistré |

## Règles métier et sécurité

| Cas | Remboursement du locataire | Versé au propriétaire ou à l'agence |
| --- | --- | --- |
| Demande en attente, ou acceptée non payée | Rien n'a été payé | Rien |
| Annulation par le locataire **jusqu'à 48 h** avant le départ | Prix et caution | Rien |
| Annulation par le locataire **moins de 48 h** avant le départ | Caution et 50 % du prix | 50 % du prix moins 10 % de commission |
| Annulation par le propriétaire ou l'agence | Prix et caution | Rien |
| Expiration | Rien n'a été payé | Rien |

- Les montants sont calculés par le serveur à partir du prix figé à la demande, jamais à partir d'un montant envoyé par le navigateur.
- La limite des 48 h est comparée à l'heure du serveur au moment où l'annulation est enregistrée.
- Une transition de statut ne s'applique qu'une fois : la base n'accepte le changement que si le statut attendu est toujours le statut actuel.
- Le versement de la part retenue et le remboursement sont exécutés par le module Paiements (phase 6), une seule fois par réservation.

**Journal d'audit** : chaque annulation (auteur, motif, montants calculés) et chaque expiration.

## Critères d'acceptation

Vérifiés à la clôture de la phase 5 (tâche 5.9). API : `backend/test/bookings-cancel.e2e-spec.ts` et `bookings-expiry.e2e-spec.ts` (aucun SMS vérifié après chaque test) ; écrans : `frontend/src/app/compte/reservations/reservations.test.tsx` et `demandes/demandes.test.tsx` ; dans le navigateur, annulation par le propriétaire, dates libérées, retrait d'une demande par le locataire : `e2e/tests/booking.spec.ts`.

- [x] Le locataire retire une demande en attente sans frais ; les destinataires sont prévenus.
- [x] Une annulation par le locataire plus de 48 h avant le départ enregistre un remboursement total.
- [x] Une annulation par le locataire moins de 48 h avant le départ enregistre, pour 157 500 FCFA de prix et 100 000 FCFA de caution : 178 750 FCFA rendus, 78 750 FCFA retenus, 7 875 FCFA de commission, 70 875 FCFA pour le bénéficiaire.
- [x] Une annulation par le propriétaire ou l'agence exige un motif et enregistre un remboursement total, sans pénalité.
- [x] Les dates sont libérées après chaque annulation ou expiration et réapparaissent dans la recherche.
- [x] Une demande sans réponse expire à son délai ; une réservation acceptée non payée expire à son délai.
- [x] Une échéance traitée deux fois, ou une annulation envoyée deux fois, ne produit qu'un seul changement et un seul enregistrement de montant.
- [x] Une annulation après le moment du départ est refusée (409).
- [x] Un chauffeur ou un compte sans droit reçoit 404.
- [x] Chaque annulation et chaque expiration crée une entrée dans le journal d'audit et prévient les deux parties dans l'application et par e-mail, sans SMS.
- [x] Toutes les routes utilisées sont documentées dans Swagger.
