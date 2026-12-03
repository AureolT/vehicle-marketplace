# CU-CON-01 — Contrat de location

Chaque réservation confirmée a un contrat écrit, le même pour les deux parties, figé au moment du paiement. Les règles sont dans [`ETATS_DES_LIEUX.md`](../ETATS_DES_LIEUX.md).

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-CON-01 |
| Acteur principal | Le système |
| Acteurs secondaires | Le locataire ; le propriétaire, ou le titulaire, les gérants et le chauffeur affecté de l'agence |
| Objectif | Donner aux deux parties un contrat identique, daté, non modifiable, qui reprend les conditions acceptées |
| Déclencheur | Paiement réussi qui confirme la réservation ([CU-PAI-01](CU-PAI-01-paiement-reservation.md)) |
| Préconditions | Réservation acceptée par le loueur puis payée par le locataire |
| Résultat attendu | Contrat figé (version du modèle, contenu, empreinte), consultable et téléchargeable en PDF par les parties |
| Résultat minimal en cas d'échec | La confirmation de la réservation n'est jamais bloquée : un contrat manquant est produit à la première consultation, à partir des données de la confirmation |

## Parcours

```mermaid
flowchart LR
    A[Demande reçue] --> B[Le loueur voit<br/>le projet de contrat]
    B --> C[Accepte la demande<br/>= accepte le contrat]
    C --> D[Le locataire voit<br/>le projet avant de payer]
    D --> E[Paie<br/>= accepte le contrat]
    E --> F[Contrat figé<br/>empreinte SHA-256]
    F --> G[Consultation et PDF<br/>pour les deux parties]
```

## Scénario principal

Exemple : Rodrigue demande le Toyota RAV4 de « Cotonou Auto Location » du 12 au 18 décembre.

1. Awa, gérante, ouvre la demande. Sous le bouton « Accepter la demande », un lien « Voir le projet de contrat » montre le contrat tel qu'il sera, et le texte « En acceptant, vous acceptez le contrat de location au nom de l'agence ».
2. Awa accepte. L'API enregistre qui a accepté et quand (déjà fait depuis la phase 5).
3. Rodrigue ouvre la page de paiement. Le même lien et le texte « En payant, vous acceptez le contrat de location » sont affichés au-dessus du bouton « Payer ».
4. Le paiement réussit. Juste après la confirmation, le système produit le contrat : version du modèle, parties, véhicule (avec l'immatriculation), période, prix, caution, conditions, politique d'annulation, les deux acceptations datées. Il en calcule l'empreinte SHA-256 et l'enregistre.
5. L'e-mail « Réservation confirmée » envoyé aux deux parties contient le lien vers le contrat.
6. Sur la réservation, Rodrigue et l'agence ouvrent « Contrat de location » : badge « Accepté par les deux parties », version, dates des acceptations, bouton « Télécharger le PDF ».
7. Le PDF est produit à partir du contrat figé : son contenu ne dépend pas des changements faits ensuite sur l'annonce, le compte ou le modèle.

## Variantes

**A. Chauffeur affecté** : Sèna voit le contrat depuis sa mission, sans les montants (prix, caution, commission), comme le reste de sa mission ([CU-AG-02](CU-AG-02-chauffeur.md)).

**B. Location avec chauffeur** : la clause « Usage du véhicule » dit que le véhicule est conduit par le chauffeur de l'agence ; le permis du locataire n'est pas mentionné.

**C. Annulation après la confirmation** : le contrat reste consultable, avec la mention « Réservation annulée le … » ; il n'est pas modifié.

**D. Nouveau modèle de contrat** : une réservation déjà confirmée garde sa version ; seules les nouvelles confirmations prennent la nouvelle.

## Cas d'erreur et exceptions

| Étape | Situation | Réponse du système |
| --- | --- | --- |
| 1, 3 | Projet demandé sur une réservation refusée, expirée ou annulée avant le paiement | API 409 : il n'y aura pas de contrat |
| 4 | Le contrat ne peut pas être produit (erreur inattendue) | La confirmation aboutit quand même ; le contrat est produit à la première consultation, avec les dates de la confirmation, et l'erreur est journalisée |
| 6 | Compte qui n'est pas partie de la réservation | API 404 |
| 6 | Chauffeur qui n'est pas affecté à la réservation | API 404 |
| 7 | Contrat dont l'empreinte ne correspond plus au contenu enregistré | PDF refusé (500), alerte dans les journaux : le contenu a été modifié en base |

## Règles métier et sécurité

- Le contrat est **figé** : aucune route ne le modifie ; l'empreinte permet de prouver qu'il n'a pas changé.
- Il ne contient que ce que les parties ont besoin de savoir : noms, immatriculation, ville et quartier de remise. Pas d'adresse e-mail, pas de numéro de pièce d'identité ni de permis. Les numéros de téléphone sont sur la réservation, pas dans le contrat.
- Les montants viennent du prix figé de la réservation ; le contrat n'en calcule aucun.
- Le texte des conditions est un texte de travail, à faire relire par un juriste avant la mise en ligne.

**Journal d'audit** : production du contrat (version, empreinte), téléchargements du PDF.

## Critères d'acceptation

Vérifiés à la clôture de la phase 7 (tâche 7.8). API : `backend/test/contracts.e2e-spec.ts` et `backend/test/inspections-model.e2e-spec.ts` ; écrans : `frontend/src/components/bookings/contract.test.tsx` ; parcours : `e2e/tests/inspection.spec.ts`.

- [x] Le paiement qui confirme une réservation produit, juste après la confirmation, un contrat avec la version du modèle, les parties, le véhicule, la période, le prix, la caution, les conditions et les deux acceptations datées.
- [x] Le loueur voit le projet de contrat avant d'accepter et le locataire avant de payer ; les deux écrans disent que l'action vaut acceptation.
- [x] Le contrat figé ne change pas quand l'annonce, le compte ou le modèle changent ; son empreinte SHA-256 correspond à son contenu.
- [x] Le PDF reprend le contrat figé et ne se télécharge que par les parties (404 pour les autres).
- [x] Le chauffeur affecté voit le contrat sans aucun montant.
- [x] L'e-mail de confirmation contient le lien vers le contrat.
