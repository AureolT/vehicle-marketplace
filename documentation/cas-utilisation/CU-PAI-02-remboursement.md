# CU-PAI-02 — Remboursement du locataire

Quand une réservation payée s'arrête avant le départ, le locataire récupère ce que prévoit la politique d'annulation, depuis les fonds conservés par la plateforme. Les montants sont déjà calculés à l'annulation (voir [CU-RES-03](CU-RES-03-annulation-expiration.md)) ; ce cas décrit comment l'argent revient réellement au locataire.

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-PAI-02 |
| Acteur principal | Le système (file des virements) |
| Acteurs secondaires | Le locataire ; l'agrégateur de paiement (FeexPay) |
| Objectif | Rendre au locataire le montant dû, une seule fois, sur son Mobile Money |
| Déclencheur | Annulation d'une réservation Confirmée ; paiement réussi sur une réservation expirée, annulée ou déjà payée ; restitution de la caution après l'état des lieux de retour (branchée en phase 7) |
| Préconditions | Un paiement réussi existe pour la réservation ; le montant à rendre est enregistré |
| Résultat attendu | Virement réussi vers le locataire, inscrit au journal des mouvements, locataire prévenu |
| Résultat minimal en cas d'échec | Le montant reste dû et visible ; nouvel essai automatique ; jamais deux remboursements pour la même raison |

## Comment l'argent revient

L'agrégateur n'a pas d'opération de remboursement d'un paiement : un remboursement est un **virement sortant** vers un numéro Mobile Money, comme un versement au propriétaire.

| Le locataire a payé par | Le remboursement part vers |
| --- | --- |
| Mobile Money | Le même numéro, sur le même réseau |
| Carte | Son numéro vérifié ; il choisit le réseau (MTN, Moov ou Celtiis) sur l'écran d'annulation ou depuis la réservation |

Les frais du virement de remboursement sont toujours payés par la plateforme : le locataire reçoit exactement le montant prévu.

## Scénario principal : annulation plus de 48 h avant le départ

Exemple : Rodrigue a payé 257 500 FCFA par MTN Mobile Money (prix 157 500 FCFA, caution 100 000 FCFA). Le 5 décembre, il annule son départ du 12.

1. L'annulation est enregistrée ([CU-RES-03](CU-RES-03-annulation-expiration.md)) avec 257 500 FCFA à rendre.
2. Dans la même opération, le système crée un virement de remboursement « À envoyer » (un seul par réservation et par raison, garanti par la base) et le place dans la file.
3. La file envoie le virement à l'agrégateur, vers le numéro MTN qui a payé. Le virement passe à « Envoyé ».
4. Quelques minutes plus tard, la file redemande l'état à l'agrégateur, qui le confirme réussi.
5. Le virement passe à « Réussi » ; le journal des mouvements inscrit la sortie de 257 500 FCFA ; le solde de la réservation est à zéro.
6. Rodrigue reçoit une notification et un e-mail « Remboursement envoyé : 257 500 FCFA sur votre MTN Mobile Money 01 97 •• •• 00 ». La réservation affiche le remboursement et sa date.

## Variantes

**A. Annulation moins de 48 h avant le départ** : 178 750 FCFA sont rendus (caution et 50 % du prix). Les 78 750 FCFA retenus partent au bénéficiaire, commission déduite ([CU-PAI-03](CU-PAI-03-versement.md)).

**B. Annulation par le propriétaire ou l'agence** : la totalité est rendue, y compris les frais de paiement si le locataire les a payés (réglage `PAYMENT_FEES_PAID_BY` à `RENTER`).

**C. Paiement en trop** : un paiement réussi arrive sur une réservation expirée, annulée ou déjà payée par une autre tentative. Ce paiement est rendu en totalité, frais compris, et le locataire reçoit une explication.

**D. Restitution de la caution** (déclencheur branché en phase 7, [CU-EDL-02](CU-EDL-02-etat-des-lieux-retour.md)) : après l'état des lieux de retour, la caution est rendue, moins une retenue acceptée (ou acceptée tacitement au bout de 48 h) ; une retenue contestée reste bloquée jusqu'à la décision de l'opératrice (phase 9), la part non contestée est rendue tout de suite.

**E. Paiement par carte, réseau pas encore choisi** : le virement attend le choix du réseau ; un rappel est envoyé dans l'application et par e-mail.

## Cas d'erreur et exceptions

| Situation | Réponse du système |
| --- | --- |
| Agrégateur indisponible, ou virement « Échoué » pour une raison passagère | Nouvel essai automatique, de plus en plus espacé (3 essais au plus, réglables), sans créer de second virement |
| Virement refusé définitivement (numéro inexistant, compte bloqué) | Virement « À corriger » ; le locataire est prévenu et peut indiquer un autre numéro vérifié par SMS ; l'opératrice le voit (écran en phase 9) |
| État « Envoyé » sans réponse de l'agrégateur | La file redemande l'état jusqu'à un résultat ; un virement envoyé n'est jamais renvoyé tant que son état n'est pas « Échoué » |
| Annulation envoyée deux fois, message de l'agrégateur reçu deux fois | Un seul virement, une seule sortie dans le journal |
| Montant au-dessus du plafond d'un virement (réglage `PAYOUT_MAX_AMOUNT`) | Découpé en plusieurs virements, suivis ensemble |
| Solde de la plateforme insuffisant chez l'agrégateur (le solde est tenu par réseau) | Virement mis en attente, alerte pour l'opératrice ; il repart quand le solde du réseau le permet, sans compter comme un essai |

## Règles métier et sécurité

- Le montant rendu est celui enregistré à l'annulation, calculé par le serveur ; il ne dépasse jamais ce qui a été payé pour la réservation.
- Un remboursement n'est créé que dans la même opération que l'événement qui le justifie (annulation, paiement en trop, restitution de la caution).
- Un virement n'est renvoyé que si l'agrégateur l'a déclaré « Échoué » ; sinon on redemande son état. Chaque envoi porte une clé d'idempotence enregistrée avant l'envoi : un envoi répété après une coupure réseau ne crée pas de second virement.
- Le numéro de remboursement est celui qui a payé, ou un numéro vérifié par SMS ; jamais un numéro saisi sans vérification.
- Prévenir le locataire : dans l'application et par e-mail, jamais par SMS.

**Journal d'audit** : création, envoi, essais, résultat et changement de numéro de chaque remboursement.

## Critères d'acceptation

Vérifiés à la clôture de la phase 6 (tâche 6.8). API : `backend/test/payments-refunds.e2e-spec.ts`, `bookings-payment.e2e-spec.ts` (paiement en trop) et `payouts.e2e-spec.ts` (annulation tardive) ; écrans : `pay-booking.test.tsx` (choix du réseau) ; parcours : `e2e/tests/payment.spec.ts`.

- [x] Une annulation par le locataire plus de 48 h avant le départ rend 257 500 FCFA sur le numéro qui a payé ; le journal de la réservation revient à zéro.
- [x] Une annulation moins de 48 h avant le départ rend 178 750 FCFA au locataire et crée le versement de 70 875 FCFA au bénéficiaire.
- [x] Une annulation par le propriétaire rend la totalité, y compris les frais payés par le locataire.
- [x] Un paiement réussi sur une réservation expirée, annulée ou déjà payée est rendu en totalité.
- [x] Un remboursement payé par carte attend le réseau choisi par le locataire, puis part vers son numéro vérifié.
- [x] Un virement échoué est relancé automatiquement sans doublon ; un refus définitif le met « À corriger » et prévient le locataire.
- [x] Une annulation ou un message reçu deux fois ne crée qu'un remboursement.
- [x] Le locataire est prévenu dans l'application et par e-mail, sans SMS.
