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

## Avis

- Seul un locataire ou un propriétaire ayant **réellement effectué la location** (état des lieux de départ
  signé) peut laisser un avis.
- Les avis sont **croisés** : le locataire note le véhicule et le propriétaire, le propriétaire note le
  locataire.
- Un avis est **publié en même temps que celui de l'autre partie**, ou **14 jours après la fin de la location** si
  l'autre partie n'a pas écrit le sien. Aucun des deux ne peut donc répondre à l'avis de l'autre en le lisant d'abord.
