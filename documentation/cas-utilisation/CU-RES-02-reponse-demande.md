# CU-RES-02 — Réponse à une demande de réservation

Le propriétaire, ou le titulaire ou un gérant de l'agence, accepte ou refuse une demande dans les 24 h. L'acceptation bloque les dates et ouvre au locataire un délai de 12 h pour payer.

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-RES-02 |
| Acteur principal | Le propriétaire particulier, ou le titulaire ou un gérant de l'agence |
| Acteurs secondaires | Le locataire ; les autres locataires ayant demandé les mêmes dates |
| Objectif | Donner une réponse claire au locataire et réserver les dates au premier accord |
| Déclencheur | Notification ou e-mail « Nouvelle demande de réservation », ou page « Demandes » de l'espace |
| Préconditions | Demande au statut En attente, délai de réponse non dépassé |
| Résultat attendu | Demande Acceptée (`ACCEPTED`, en attente de paiement) avec dates bloquées, ou Refusée (`DECLINED`) avec un motif |
| Résultat minimal en cas d'échec | La demande reste En attente ; aucune date n'est bloquée |

## Parcours

```mermaid
flowchart LR
    A[Demandes à traiter<br/>compte à rebours 24 h] --> B[Détail de la demande<br/>locataire vérifié, prix, net]
    B --> C{Réponse}
    C -- accepter --> D[Acceptée<br/>dates bloquées<br/>paiement sous 12 h]
    D --> E[Demandes qui chevauchent<br/>refusées automatiquement]
    C -- refuser + motif --> F[Refusée<br/>locataire prévenu]
```

## Scénario principal : acceptation

Exemple : Awa, gérante de « Cotonou Auto Location », traite la demande de Rodrigue.

1. Awa ouvre « Demandes » : les demandes en attente sont triées par échéance, la plus proche d'abord, avec le temps restant.
2. Elle ouvre la demande : locataire (prénom et nom, badges Identité, Permis et Téléphone vérifiés, ancienneté), message, dates, option chauffeur, confirmation que le véhicule est libre sur toute la période, et « Ce que vous recevrez » : prix de la location, commission de la plateforme, versement au départ. La caution est indiquée à part.
3. Elle clique sur « Accepter la demande ».
4. Le système vérifie que la demande est toujours en attente, que l'annonce est publiée et que les dates sont libres, puis passe la demande au statut Acceptée et **bloque les dates** (la base refuse tout chevauchement, même si deux acceptations arrivent au même instant).
5. Le délai de paiement est fixé : 12 h après l'acceptation, ramené au début du jour de départ s'il arrive plus tôt.
6. Les autres demandes en attente sur ce véhicule qui chevauchent ces dates sont **refusées automatiquement** avec le motif « Véhicule indisponible ».
7. Rodrigue reçoit une notification et un e-mail « Demande acceptée » avec l'heure limite de paiement. Les locataires refusés à l'étape 6 sont prévenus aussi.
8. Le calendrier du véhicule montre la période comme réservée, et la recherche publique ne propose plus le véhicule sur ces dates.

La réservation reste Acceptée jusqu'au paiement ([CU-PAI-01](CU-PAI-01-paiement-reservation.md)), qui la confirme, ou jusqu'à l'expiration ([CU-RES-03](CU-RES-03-annulation-expiration.md)).

## Variante : refus

À l'étape 3, Awa choisit un motif (« Véhicule indisponible », « Profil du locataire non adapté », « Autre motif ») avec un commentaire facultatif (300 caractères au plus), puis clique sur « Refuser ».

1. La demande passe au statut Refusée. Aucune date n'est bloquée, aucun montant n'a été prélevé.
2. Rodrigue reçoit une notification et un e-mail avec le motif. L'écran « Demande refusée » lui propose des véhicules libres sur les mêmes dates, et ses dates et options restent prêtes pour une nouvelle demande.

Le motif « Profil du locataire non adapté » est montré au locataire sans le commentaire libre, qui reste interne.

## Qui peut répondre

| Véhicule | Peut répondre | Ne peut pas répondre |
| --- | --- | --- |
| D'un particulier | Le propriétaire | Tout autre compte |
| D'une agence | Le titulaire et les gérants | Un chauffeur, un membre d'une autre agence |

La demande est visible par tous ceux qui peuvent répondre ; la première réponse enregistrée l'emporte.

## Cas d'erreur et exceptions

| Étape | Situation | Réponse du système |
| --- | --- | --- |
| 3 | Délai de 24 h dépassé | « Cette demande a expiré », API 409 |
| 3 | Déjà acceptée ou refusée par un autre gestionnaire | Statut actuel affiché, API 409 |
| 3 | Demande annulée par le locataire entre-temps | « Le locataire a retiré sa demande », API 409 |
| 4 | Dates prises entre-temps (autre demande acceptée, indisponibilité ajoutée) | Acceptation refusée, API 409 ; la demande reste en attente et peut être refusée |
| 4 | Annonce dépubliée ou suspendue | Acceptation refusée, API 409 |
| 3 | Compte qui n'a pas le droit de répondre | API 404 : l'existence de la demande n'est pas révélée |
| Variante | Refus sans motif | Envoi bloqué, API 400 |
| — | Indisponibilité ajoutée par le propriétaire sur des dates déjà acceptées | Refusée, API 409 : il doit annuler la réservation ([CU-RES-03](CU-RES-03-annulation-expiration.md)) |

## Règles métier et sécurité

- Une demande en attente **ne bloque pas** les dates ; une réservation Acceptée, Confirmée ou En cours les bloque. La garantie est en base (contrainte d'exclusion sur les intervalles de dates, comme les indisponibilités).
- Le montant net affiché est calculé par le serveur : prix de la location − commission (10 % au lancement), à partir du prix figé à la demande.
- Le numéro de téléphone du locataire n'est montré au propriétaire qu'une fois la réservation payée ([CU-PAI-01](CU-PAI-01-paiement-reservation.md)).
- Les droits sont vérifiés par le serveur sur chaque route ; un chauffeur ne voit jamais les demandes.

**Journal d'audit** : acceptation, refus (avec le motif), refus automatique des demandes qui chevauchent.

## Critères d'acceptation

Vérifiés à la clôture de la phase 5 (tâche 5.9). API : `backend/test/bookings-response.e2e-spec.ts` (aucun SMS, journal d'audit, réponses simultanées) ; écrans : `frontend/src/app/compte/demandes/demandes.test.tsx` ; dans le navigateur, acceptation puis dates bloquées dans le calendrier et sur la fiche, e-mail au locataire : `e2e/tests/booking.spec.ts`.

- [x] Le propriétaire, le titulaire ou un gérant accepte une demande en attente : statut Acceptée, délai de paiement correct, dates bloquées dans le calendrier et la recherche.
- [x] Les demandes en attente qui chevauchent sont refusées automatiquement avec le motif « Véhicule indisponible », et leurs locataires sont prévenus.
- [x] Deux acceptations simultanées de demandes qui se chevauchent : une seule réussit, l'autre reçoit 409.
- [x] Un refus exige un motif ; le locataire le reçoit, sans le commentaire interne pour « Profil du locataire non adapté ».
- [x] Une demande expirée, annulée ou déjà traitée ne peut plus être acceptée ni refusée (409).
- [x] Un chauffeur, un membre d'une autre agence ou un compte quelconque reçoit 404 sur la demande.
- [x] Une indisponibilité qui chevauche une réservation acceptée est refusée (409).
- [x] Le locataire reçoit une notification et un e-mail à chaque réponse ; aucun SMS n'est envoyé.
- [x] Chaque réponse crée une entrée dans le journal d'audit.
- [x] Toutes les routes utilisées sont documentées dans Swagger.
