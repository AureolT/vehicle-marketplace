# Réservations et avis

Règles métier validées le 30 novembre 2026, à appliquer en phase 5 (réservations) et en phase 8 (avis).
**Rien n'est encore codé.** Les écrans correspondants sont dessinés sur `/maquettes` (en développement).
Les montants, la caution et l'annulation sont décrits dans [`PAIEMENTS.md`](PAIEMENTS.md).

## Déroulé d'une réservation

```mermaid
flowchart LR
    A[Demande du locataire] --> B{Réponse sous 24 h ?}
    B -- refus ou pas de réponse --> X[Demande refusée ou expirée<br/>aucun paiement]
    B -- accord --> C{Paiement sous 12 h ?}
    C -- non --> Y[Réservation expirée<br/>dates libérées]
    C -- oui --> D[Réservation confirmée<br/>contrat signé]
    D --> E[État des lieux de départ<br/>signé par les deux parties]
    E --> F[Location en cours]
    F --> G[État des lieux de retour]
    G --> H[Caution restituée<br/>avis croisés]
```

1. **Demande** : le locataire choisit ses dates (règles de durée et de préavis de l'annonce, voir
   [`VEHICULES.md`](VEHICULES.md)) et envoie sa demande. Il ne paie rien à ce stade.
2. **Réponse du propriétaire ou de l'agence sous 24 h.** Sans réponse dans ce délai, la demande expire
   automatiquement et le locataire est prévenu.
3. **Paiement sous 12 h après l'accord** : prix de la location et caution. Sans paiement, la réservation
   expire et les dates sont libérées.
4. **Confirmation** : le contrat est accepté par les deux parties, reçu et contrat envoyés par e-mail.

Parcours détaillés, erreurs et critères d'acceptation :
[CU-RES-01 Demande](cas-utilisation/CU-RES-01-demande-reservation.md),
[CU-RES-02 Réponse](cas-utilisation/CU-RES-02-reponse-demande.md),
[CU-RES-03 Annulation et expiration](cas-utilisation/CU-RES-03-annulation-expiration.md).

## Statuts

| Statut | Signification | Dates bloquées |
| --- | --- | --- |
| `PENDING` | Demande envoyée, en attente de réponse | Non |
| `DECLINED` | Refusée par le propriétaire ou l'agence (motif obligatoire) | Non |
| `EXPIRED` | Pas de réponse sous 24 h, ou pas de paiement sous 12 h après l'accord | Non |
| `ACCEPTED` | Acceptée, en attente de paiement | Oui |
| `CONFIRMED` | Payée (phase 6) | Oui |
| `IN_PROGRESS` | État des lieux de départ signé par les deux parties (phase 7) | Oui |
| `COMPLETED` | État des lieux de retour fait (phase 7) | Non |
| `CANCELLED` | Annulée, avec son auteur (locataire ou propriétaire) | Non |

Décisions du 30 novembre 2026 pour la phase 5 :

- **Les dates sont bloquées à l'acceptation**, pas à la demande : plusieurs locataires peuvent demander les
  mêmes jours, et accepter une demande refuse automatiquement les demandes en attente qui la chevauchent. La
  base l'interdit comme pour les indisponibilités (contrainte d'exclusion, `btree_gist`).
- **La phase 5 s'arrête au statut `ACCEPTED`** : le passage à `CONFIRMED` est branché en phase 6, derrière une
  interface de paiement avec un fournisseur de développement.
- **Le prix est figé à la demande** (détail du calcul, caution et taux de commission en francs CFA entiers).
- **Moment du départ** : début du premier jour de location, 00 h 00 heure du Bénin. Il sert à la limite des
  48 h et aux délais de réponse et de paiement, qui ne le dépassent jamais.
- **Annulation par le propriétaire ou l'agence** : remboursement total du locataire, motif obligatoire, aucune
  pénalité ; tracée pour le suivi par l'administration (phase 9).
- **Rôle Chauffeur (`DRIVER`)** créé avec ce module : il ne voit que ses missions, jamais les demandes.

## Avis

- Seul un locataire ou un propriétaire ayant **réellement effectué la location** (état des lieux de départ
  signé) peut laisser un avis.
- Les avis sont **croisés** : le locataire note le véhicule et le propriétaire, le propriétaire note le
  locataire.
- Un avis est **publié en même temps que celui de l'autre partie**, ou **14 jours après la fin de la location** si
  l'autre partie n'a pas écrit le sien. Aucun des deux ne peut donc répondre à l'avis de l'autre en le lisant d'abord.
