# CU-EDL-02 — État des lieux de retour et caution

Au retour du véhicule, le loueur le compare à l'état des lieux de départ et peut demander une retenue sur la caution ; le locataire accepte ou conteste. La réponse termine la location et rend la caution. Les règles sont dans [`ETATS_DES_LIEUX.md`](../ETATS_DES_LIEUX.md) et [`PAIEMENTS.md`](../PAIEMENTS.md).

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-EDL-02 |
| Acteur principal | Le loueur : propriétaire particulier, ou titulaire, gérant ou chauffeur affecté de l'agence |
| Acteurs secondaires | Le locataire (réponse) ; le système (délais, remboursement [CU-PAI-02](CU-PAI-02-remboursement.md), versement [CU-PAI-03](CU-PAI-03-versement.md)) |
| Objectif | Constater l'état du véhicule rendu et régler la caution sans dispute ni oubli |
| Déclencheur | Retour du véhicule |
| Préconditions | Réservation En cours (`IN_PROGRESS`), état des lieux de départ signé |
| Résultat attendu | Réservation Terminée (`COMPLETED`), caution rendue moins la retenue acceptée, retenue versée au loueur |
| Résultat minimal en cas d'échec | La caution reste conservée par la plateforme et visible ; elle n'est jamais perdue : les délais automatiques la rendent ou la mettent en litige |

## Parcours

```mermaid
flowchart LR
    A[Location en cours] --> B[Le loueur compare<br/>photos et relevés]
    B --> C{Nouveau dégât,<br/>carburant, km ?}
    C -- non --> D[Envoi sans retenue]
    C -- oui --> E[Envoi avec retenue<br/>montant, motif, justificatif]
    D --> F{Le locataire<br/>sous 48 h}
    E --> F
    F -- "accepte ou<br/>sans réponse" --> G[Terminée<br/>caution moins la retenue rendue<br/>retenue versée au loueur]
    F -- conteste --> H[Terminée<br/>part non contestée rendue<br/>retenue bloquée : litige]
    A -- "rien 48 h<br/>après la fin" --> I[Terminée<br/>caution rendue en totalité]
```

## Scénario principal : retenue acceptée

Exemple : Rodrigue rend le RAV4 le 19 décembre à 9 h 12. Caution : 100 000 FCFA.

1. Sèna ouvre la mission puis « Faire l'état des lieux de retour ». Pour chaque vue, la photo du départ est affichée à côté de l'appareil, pour reprendre le même angle.
2. Il saisit le kilométrage (85 498 km) ; l'écran montre « 1 186 km parcourus sur 1 400 inclus » (7 jours × 200 km). Carburant 3/4, propre, équipements présents.
3. Il ajoute un nouveau dégât : « Rayure de 15 cm sur la portière arrière droite », avec sa photo.
4. Il demande une retenue de 25 000 FCFA, motif « Dégât », explication « Réparation chez le carrossier », et joint le devis (PDF ou photo).
5. Il envoie. L'état des lieux passe à Envoyé ; Rodrigue est prévenu (application et e-mail) : « État des lieux de retour à examiner avant le 21 décembre à 9 h 15 ».
6. Rodrigue ouvre l'écran : relevés avant → après, photos côte à côte, dégât signalé avec le devis, et « Votre caution : 100 000 − 25 000 = 75 000 FCFA rendus si vous acceptez ».
7. Il clique sur « J'accepte et je signe ».
8. Dans la même opération : l'état des lieux passe à Signé, la réservation à Terminée, le remboursement de 75 000 FCFA (caution) et le versement de 25 000 FCFA (retenue, sans commission) sont créés et placés dans la file.
9. Les deux parties sont prévenues. Rodrigue peut laisser un avis (phase 8).

## Variantes

**A. Pas de retenue** (étape 4) : Rodrigue voit « Votre caution de 100 000 FCFA vous sera rendue » et confirme ; la caution est rendue en totalité. Il peut ajouter une remarque.

**B. Retenue contestée** (étape 7)

1. Rodrigue clique sur « Je conteste la retenue » et explique pourquoi (obligatoire).
2. L'état des lieux passe à Contesté, la réservation à Terminée. Les 75 000 FCFA non contestés lui sont rendus tout de suite ; les 25 000 FCFA restent conservés par la plateforme.
3. Le loueur et l'opératrice sont prévenus ; l'opératrice tranche dans un litige (phase 9), qui décide du remboursement ou du versement de la retenue.

**C. Pas de réponse du locataire** : un rappel part 24 h avant la fin du délai de 48 h (`RETURN_RESPONSE_HOURS`). À la fin du délai, l'état des lieux est **accepté tacitement** : même suite qu'à l'étape 8, avec la mention « acceptation tacite ».

**D. Pas d'état des lieux de retour** : 24 h avant la clôture, le loueur est prévenu. 48 h après la fin de la location (`RETURN_INSPECTION_DEADLINE_HOURS`), la réservation est Terminée automatiquement et la caution rendue en totalité. Une réclamation plus tardive passe par un litige.

**E. Signature sur le téléphone du loueur** : comme au départ, avec un code SMS envoyé au numéro vérifié du locataire, pour accepter (avec ou sans retenue). Contester se fait toujours depuis le compte du locataire.

**F. Retour anticipé** : l'état des lieux de retour peut être fait dès que la location est en cours ; le prix n'est pas recalculé.

**G. Caution à 0 FCFA** : pas de retenue possible ; l'acceptation termine la location.

## Cas d'erreur et exceptions

| Étape | Situation | Réponse du système |
| --- | --- | --- |
| 1 | Réservation pas En cours | API 409 |
| 1 | Compte qui n'est ni le loueur, ni un gérant ou le titulaire de l'agence, ni le chauffeur affecté | API 404 |
| 4 | Retenue supérieure à la caution, négative ou à virgule | Message sous le champ, API 400 |
| 4 | Retenue sans motif ni explication | API 400 |
| 4 | Justificatif qui n'est ni une image ni un PDF, ou trop lourd | API 400 ou 413 |
| 5 | Photo obligatoire ou kilométrage manquant ; kilométrage inférieur à celui du départ | API 422 |
| 7 | Le locataire répond sur une version modifiée depuis son ouverture | API 409, à relire |
| 7 | Réponse après l'acceptation tacite | API 409, résultat affiché |
| 7 | Réponse et acceptation tacite simultanées | Changements d'état conditionnels : une seule aboutit, jamais deux remboursements |
| B1 | Contestation sans explication | API 400 |

## Règles métier et sécurité

- La caution est **conservée par la plateforme** jusqu'à la réponse ; le loueur ne la touche jamais directement.
- La retenue ne dépasse jamais la caution ; tous les montants sont des entiers en FCFA.
- Aucune commission sur une retenue ; les frais du virement suivent le réglage `PAYOUT_FEES_PAID_BY`. Une dette du loueur ([CU-PAI-03](CU-PAI-03-versement.md)) est déduite de la retenue versée.
- Un seul remboursement de caution et un seul versement de retenue par réservation (`dedupeKey` unique).
- Les délais automatiques passent par la file BullMQ et un balayage régulier, comme les expirations des réservations ; ils sont idempotents.
- Photos et justificatifs : mêmes règles qu'au départ (privés, horodatés par le serveur, liens signés de 5 minutes).

**Journal d'audit** : envoi (avec la retenue demandée), réouverture, acceptation, contestation, acceptation tacite, clôture automatique (chacune avec les montants remboursé et retenu), puis chaque virement abouti.

## Critères d'acceptation

Vérifiés à la clôture de la phase 7 (tâche 7.8). API : `backend/test/inspections-return.e2e-spec.ts`, `backend/test/inspections-model.e2e-spec.ts` et `backend/src/inspections/inspection-rules.spec.ts` ; écrans : `frontend/src/components/inspections/inspection-return.test.tsx` ; parcours : `e2e/tests/inspection.spec.ts`.

- [x] Le loueur remplit l'état des lieux de retour d'une réservation en cours, avec les photos du départ en regard ; l'envoi exige les 8 photos et un kilométrage au moins égal à celui du départ.
- [x] Une retenue est refusée au-delà de la caution ou sans motif (400).
- [x] Le locataire qui accepte termine la réservation : caution moins la retenue remboursée, retenue versée au loueur sans commission, une seule fois.
- [x] Le locataire qui conteste reçoit tout de suite la part non contestée ; la retenue reste conservée et un litige est attendu.
- [x] Sans réponse en 48 h, l'état des lieux est accepté tacitement, avec un rappel 24 h avant.
- [x] Sans état des lieux de retour 48 h après la fin, la réservation est terminée et la caution rendue en totalité.
- [x] Une réponse et un délai automatique simultanés ne produisent qu'un résultat.
