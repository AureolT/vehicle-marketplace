# CU-EDL-01 — État des lieux de départ

À la remise du véhicule, le loueur photographie et décrit le véhicule ; le locataire vérifie et signe. La signature des deux côtés démarre la location et déclenche le versement au loueur. Les règles sont dans [`ETATS_DES_LIEUX.md`](../ETATS_DES_LIEUX.md).

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-EDL-01 |
| Acteur principal | Le loueur : propriétaire particulier, ou titulaire, gérant ou chauffeur affecté de l'agence |
| Acteurs secondaires | Le locataire (signature) ; le système (versement, [CU-PAI-03](CU-PAI-03-versement.md)) |
| Objectif | Constater l'état du véhicule à la remise, d'un commun accord, pour servir de référence au retour |
| Déclencheur | Remise du véhicule, le jour du départ ou la veille |
| Préconditions | Réservation Confirmée (`CONFIRMED`), date du jour entre la veille du départ et le dernier jour de location |
| Résultat attendu | État des lieux signé des deux côtés et figé, réservation En cours (`IN_PROGRESS`), versement au départ créé, les deux parties prévenues |
| Résultat minimal en cas d'échec | La réservation reste Confirmée ; ce qui a été saisi est gardé ; aucun versement ne part sans la signature du locataire |

## Parcours

```mermaid
flowchart LR
    A[Réservation confirmée] --> B[Le loueur prend<br/>les 8 photos]
    B --> C[Relevés : km, carburant,<br/>propreté, équipements]
    C --> D[Dégâts déjà présents<br/>avec photo]
    D --> E[Envoi<br/>signature du loueur]
    E --> F{Le locataire}
    F -- "signe : application<br/>ou code SMS" --> G[Location en cours<br/>versement au loueur]
    F -- "signale une différence" --> H[Retour au loueur<br/>avec le commentaire]
    H --> B
```

## Scénario principal

Exemple : le 12 décembre à 8 h 45, Sèna, chauffeur de « Cotonou Auto Location », remet le RAV4 à Rodrigue à Cadjèhoun.

1. Sèna ouvre la mission puis « Faire l'état des lieux de départ ». L'écran demande les 8 photos dans l'ordre : avant, arrière, côté gauche, côté droit, tableau de bord, intérieur avant, intérieur arrière, coffre. Chaque photo est prise avec l'appareil du téléphone, réduite et envoyée tout de suite ; l'heure de réception est affichée dessous.
2. Il saisit le kilométrage (84 312 km), le carburant (3/4), la propreté (propre) et coche les équipements présents.
3. Il ajoute un dégât déjà présent : « Rayure de 10 cm sur le pare-chocs arrière, côté droit », avec sa photo.
4. Il relit le résumé et clique sur « Envoyer pour signature ». L'état des lieux passe à Envoyé ; ce clic vaut sa signature, au nom de l'agence.
5. Rodrigue, connecté sur son téléphone, reçoit la notification « État des lieux à signer ». Il ouvre l'écran : badge « Signé par Cotonou Auto Location », relevés, photos, dégâts, et le texte « En signant, vous confirmez que les photos et relevés correspondent au véhicule remis. Ils serviront de référence au retour. »
6. Il clique sur « Je confirme et je signe ».
7. Dans la même opération : l'état des lieux passe à Signé et ne change plus, la réservation passe de Confirmée à En cours, le versement au départ de 141 750 FCFA est créé et placé dans la file ([CU-PAI-03](CU-PAI-03-versement.md)).
8. Rodrigue voit « Bonne route ! » et la date de retour. Le titulaire et les gérants reçoivent « Location démarrée, versement en route », dans l'application et par e-mail ; Sèna voit sa mission « En cours ».

## Variantes

**A. Le locataire n'est pas connecté** (étape 5)

1. Sèna clique sur « Faire signer avec un code ». Un code à 6 chiffres est envoyé par SMS au **numéro vérifié** de Rodrigue (jamais à un numéro saisi).
2. Rodrigue relit l'état des lieux sur le téléphone de Sèna et tape le code.
3. La suite est celle de l'étape 7 ; la signature est enregistrée « par code SMS ».

**B. Différence signalée** (étape 6)

1. Rodrigue clique sur « Signaler une différence » et écrit ce qui ne va pas (obligatoire, 500 caractères au plus), par exemple « Le rétroviseur gauche est fissuré ».
2. L'état des lieux revient en saisie, avec le commentaire de Rodrigue affiché en haut. Sèna est prévenu.
3. Sèna ajoute le dégât et sa photo, puis renvoie : retour à l'étape 4. Les commentaires restent dans l'historique de l'état des lieux.

**C. Le loueur reprend sa saisie** : tant que le locataire n'a pas signé, le loueur peut rouvrir un état des lieux Envoyé pour le corriger ; il repasse en saisie et le locataire est prévenu que la version à signer a changé.

**D. Véhicule non remis**

1. Le 12 décembre à 12 h 00 (heure du Bénin), aucun état des lieux de départ n'a été envoyé.
2. Sur sa réservation, Rodrigue voit « Le véhicule ne vous a pas été remis ? » et le bouton « Déclarer le véhicule non remis ». Il confirme.
3. La réservation est annulée **par le loueur**, motif « Véhicule non remis » ; Rodrigue est remboursé en totalité ([CU-PAI-02](CU-PAI-02-remboursement.md)) ; le titulaire et les gérants sont prévenus. La déclaration est comptée au loueur (tableau de bord de l'opératrice, phase 9).

Si un état des lieux a été envoyé, la déclaration n'est plus possible : Rodrigue signe ou signale une différence ; un désaccord qui persiste passe par un litige (phase 9).

**E. Agence sans chauffeur affecté, ou propriétaire particulier** : le titulaire, un gérant ou le propriétaire remplit l'état des lieux depuis la réservation reçue.

## Cas d'erreur et exceptions

| Étape | Situation | Réponse du système |
| --- | --- | --- |
| 1 | Réservation pas Confirmée (en attente de paiement, annulée, déjà en cours) | API 409, statut actuel affiché |
| 1 | Avant la veille du départ, ou après le dernier jour | « L'état des lieux s'ouvre le … », API 409 |
| 1 | Compte qui n'est ni le loueur, ni un gérant ou le titulaire de l'agence, ni le chauffeur affecté | API 404 ; un gérant d'une autre agence aussi |
| 1 | Photo trop lourde (plus de 8 Mo) ou qui n'est pas une image | Message sous la photo, API 413 ou 400 ; la photo n'est pas gardée |
| 1 | Réseau coupé pendant l'envoi d'une photo | La photo reste à envoyer sur l'écran ; les autres sont gardées |
| 4 | Photo obligatoire ou kilométrage manquant | « Il manque : … », API 422 |
| 6 | Le locataire signe une version qui a changé depuis son ouverture (variante C) | « L'état des lieux a été modifié, relisez-le », API 409 |
| 6 | Signature du locataire par un autre compte | API 404 |
| A1 | Locataire sans numéro vérifié | Code impossible : il doit signer depuis son compte |
| A2 | Code erroné ou expiré (10 minutes), trop d'essais | Message, API 400 ou 429, comme les autres codes |
| 7 | Deux signatures simultanées, ou signature et annulation simultanées | Changements d'état conditionnels : un seul aboutit ; jamais deux versements |
| D2 | Déclaration avant midi ou après l'envoi d'un état des lieux | API 409 |

## Règles métier et sécurité

- Le versement ne part **jamais** sur la seule déclaration du loueur : il faut la signature du locataire, dans son compte ou par un code envoyé à son numéro vérifié.
- Les photos sont horodatées par le serveur à leur réception ; la date du téléphone et les données EXIF ne comptent pas.
- Photos et relevés ne sont visibles que par les parties de la réservation (et par l'opératrice dans un litige) ; liens de lecture signés valables 5 minutes.
- Un état des lieux signé est figé : aucune route ne le modifie.
- Un seul état des lieux de départ par réservation (contrainte d'unicité en base).
- Le chauffeur ne voit aucun montant, même au moment de la signature.

**Journal d'audit** : envoi (version), réouverture, différence signalée, signature (application ou code, qui démarre la location), déclaration de véhicule non remis.

## Critères d'acceptation

Vérifiés à la clôture de la phase 7 (tâche 7.8). API : `backend/test/inspections-departure.e2e-spec.ts` et `backend/test/inspections-model.e2e-spec.ts` ; écrans : `frontend/src/components/inspections/inspection-departure.test.tsx` ; parcours : `e2e/tests/inspection.spec.ts`.

- [x] Le loueur, un gérant, le titulaire ou le chauffeur affecté remplit l'état des lieux de départ d'une réservation confirmée, de la veille du départ au dernier jour ; les autres comptes reçoivent 404.
- [x] L'envoi exige les 8 photos et le kilométrage ; les photos sont horodatées par le serveur.
- [x] La signature du locataire, dans son compte ou par un code SMS envoyé à son numéro vérifié, passe la réservation En cours et crée le versement au départ, une seule fois.
- [x] Une différence signalée renvoie l'état des lieux au loueur avec le commentaire ; rien ne démarre.
- [x] Une version modifiée après son ouverture ne peut pas être signée sans être relue (409).
- [x] Sans état des lieux envoyé à midi le jour du départ, le locataire peut déclarer le véhicule non remis : réservation annulée par le loueur, remboursement total.
- [x] Un état des lieux signé ne peut plus être modifié.
