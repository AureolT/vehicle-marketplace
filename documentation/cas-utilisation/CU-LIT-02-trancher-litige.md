# CU-LIT-02 — Trancher un litige

L'opératrice examine le dossier d'un litige et rend une décision motivée : ce que le loueur garde de la caution, ce qui est remboursé au locataire. Les virements partent d'eux-mêmes. Les règles sont dans [`ADMINISTRATION.md`](../ADMINISTRATION.md).

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-LIT-02 |
| Acteur principal | L'opératrice (rôle `ADMIN`) |
| Acteurs secondaires | Le locataire et le loueur (prévenus) ; l'agrégateur de paiement (virements) |
| Objectif | Mettre fin au litige par une décision juste, motivée et appliquée sans action manuelle sur l'argent |
| Déclencheur | « Litiges » dans l'espace d'administration |
| Préconditions | Litige ouvert ou en analyse |
| Résultat attendu | Litige tranché, décision visible des deux parties, virements créés, dette éventuelle du loueur enregistrée |
| Résultat minimal en cas d'échec | Le litige reste ouvert, rien n'est versé |

## Parcours

```mermaid
flowchart LR
    A[File des litiges<br/>par échéance] --> B[Dossier<br/>contrat, états des lieux, échanges]
    B --> C[Message aux parties<br/>si besoin]
    B --> D[Décision<br/>caution, remboursement, explication]
    D --> E[Caution : part au loueur,<br/>reste au locataire]
    D --> F[Remboursement au locataire<br/>versement réduit ou dette]
```

## Scénario principal

Exemple : litige `LIT-0042`, désaccord sur la caution de 100 000 FCFA ; Cotonou Auto Location retient 40 000 FCFA pour deux rayures.

1. L'opératrice ouvre « Litiges » : les litiges sont triés par date de décision visée ; `LIT-0042` est dû aujourd'hui.
2. Le dossier montre la réservation, le contrat, les photos de départ et de retour vue par vue, la retenue et son devis, la contestation, les échanges et l'historique de la réservation.
3. Elle constate qu'une rayure figurait déjà au départ. Elle choisit « Retenir une partie de la caution », saisit 25 000 FCFA et explique : « La rayure du pare-chocs était déjà présente au départ. La rayure de la portière arrière droite est retenue (devis de 25 000 FCFA). »
4. L'écran résume l'effet avant l'envoi : 25 000 FCFA versés au loueur, 15 000 FCFA rendus au locataire (60 000 FCFA lui ont déjà été rendus à la contestation).
5. L'API vérifie les montants et enregistre la décision sous le verrou de la réservation : virement `DEPOSIT_RETENTION` au loueur sans commission, remboursement `DEPOSIT_RETURN` au locataire.
6. Le litige passe « Tranché » ; les deux parties sont prévenues et lisent la décision et son explication sur la réservation.

## Variantes

**A. Remboursement sur le prix** (panne pendant la location) : l'opératrice rembourse 2 jours sur 6, soit 52 500 FCFA. Dohoun rend sa commission sur cette part (5 250 FCFA) ; les 47 250 FCFA restants sont retirés du versement du loueur s'il n'est pas parti, sinon ils deviennent une dette retenue sur ses versements suivants ([CU-PAI-03](CU-PAI-03-versement.md), variante B). Le locataire est remboursé tout de suite.

**B. Locataire absent** : le formulaire propose la règle de l'annulation tardive (caution et 50 % du prix rendus, le reste versé au loueur moins la commission) ; l'opératrice peut la changer. La réservation est annulée avec le motif « Locataire absent ».

**C. Aucune somme** : l'opératrice tranche sans mouvement d'argent (par exemple, retenue confirmée en entier) ; la caution bloquée suit la décision.

**D. Question aux parties** : avant de décider, l'opératrice écrit dans le fil ; les parties sont prévenues.

## Cas d'erreur et exceptions

| Étape | Situation | Réponse du système |
| --- | --- | --- |
| 1 | Compte sans rôle `ADMIN` | API 403 ; l'espace d'administration n'apparaît pas |
| 5 | Part de la caution supérieure à la caution encore conservée | API 400 |
| 5 | Remboursement supérieur à ce que le locataire a payé, moins ce qui lui a déjà été rendu | API 400 |
| 5 | Explication absente | API 400 |
| 5 | Litige déjà tranché ou retiré (deux décisions en même temps) | API 409 : une seule décision est enregistrée |
| 5 | Virement refusé ensuite par l'agrégateur | La décision reste ; le virement suit son cours habituel (essais, « à corriger », [CU-ADM-03](CU-ADM-03-versements.md)) |

## Règles métier et sécurité

- Une décision est définitive sur Dohoun et ne se modifie pas ; elle rappelle que le recours hors plateforme reste possible.
- Tous les mouvements sont calculés par le serveur et inscrits au journal des mouvements ; une décision ne crée jamais deux fois le même virement (clé unique par décision).
- La décision et son explication sont visibles des deux parties ; les notes internes n'existent pas : tout ce que l'opératrice écrit aux parties est dans le fil.

**Journal d'audit** : décision (opératrice, montants, explication), virements et dette créés.

## Critères d'acceptation

Vérifiés à la clôture de la phase 9 (tâche 9.8). API : `backend/test/disputes.e2e-spec.ts`, `backend/src/disputes/dispute-rules.spec.ts` et `backend/src/payments/payment-rules.spec.ts` ; écrans : `frontend/src/app/compte/administration/litiges/admin-disputes.test.tsx` ; parcours : `e2e/tests/disputes.spec.ts`.

- [x] Seul un compte `ADMIN` voit la file des litiges, triée par échéance, et le dossier complet (contrat, états des lieux comparés, paiements, échanges, historique).
- [x] La décision fixe la part de la caution versée au loueur et le remboursement au locataire dans les limites (400 sinon), avec une explication obligatoire.
- [x] La caution est partagée par un versement sans commission et un remboursement ; un remboursement sur le prix réduit le versement non parti ou crée une dette, commission rendue sur cette part.
- [x] Pour un locataire absent, la règle de l'annulation tardive est proposée et la réservation est annulée avec ce motif.
- [x] Une seule décision par litige, même si deux arrivent ensemble ; les deux parties sont prévenues.
