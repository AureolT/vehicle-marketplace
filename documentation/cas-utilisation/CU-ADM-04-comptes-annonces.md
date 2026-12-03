# CU-ADM-04 — Comptes, annonces, villes et journal d'audit

L'opératrice retrouve un compte ou une annonce, les suspend quand les règles l'exigent, gère les villes proposées, consulte les réglages et le journal d'audit. Les règles sont dans [`ADMINISTRATION.md`](../ADMINISTRATION.md).

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-ADM-04 |
| Acteur principal | L'opératrice (rôle `ADMIN`) |
| Acteurs secondaires | Le compte ou le loueur concerné (prévenu) |
| Objectif | Protéger la plateforme (fraude, abus, annonce trompeuse) et tenir la liste des villes |
| Déclencheur | « Comptes », « Annonces », « Villes », « Réglages » ou « Journal d'audit » dans l'espace d'administration |
| Préconditions | Être connecté avec le rôle `ADMIN` |
| Résultat attendu | Compte ou annonce suspendu ou rétabli, ville ajoutée ou modifiée, chaque action journalisée |
| Résultat minimal en cas d'échec | Rien ne change ; le message dit pourquoi |

## Parcours

```mermaid
flowchart LR
    A[Comptes] --> B[Fiche du compte]
    B -- "suspendre (motif)" --> C[Sessions fermées<br/>demandes en attente closes]
    C -- réactiver --> B
    D[Annonces] -- "suspendre (motif)" --> E[Annonce retirée<br/>de la recherche]
    E -- rétablir --> D
    F[Villes] --> G[Ajouter, activer,<br/>désactiver, ordonner]
    H[Journal d'audit] --> I[Filtres]
```

## Scénario principal

Exemple : plusieurs locataires signalent qu'un propriétaire demande d'être payé en dehors de Dohoun.

1. L'opératrice cherche le compte par son nom, son e-mail ou son téléphone.
2. La fiche montre les rôles, la vérification d'identité, l'agence, les réservations (en cours, terminées), les annulations par le loueur sur 90 jours, les litiges et les avis signalés.
3. Elle clique sur « Suspendre », saisit le motif (« Paiements demandés hors de Dohoun ») et confirme.
4. L'API passe le compte « suspendu », ferme ses sessions, refuse ses demandes reçues en attente et retire celles qu'il a envoyées ; les réservations payées se poursuivent. Ses annonces et son profil public ne sont plus visibles.
5. Le compte est prévenu par e-mail avec le motif ; les locataires dont la demande est refusée sont prévenus comme pour un refus.
6. Plus tard, l'opératrice le réactive ; ses annonces publiées redeviennent visibles.

## Variantes

**A. Suspendre une annonce** : depuis « Annonces » (recherche par marque, modèle, plaque ou loueur), l'opératrice suspend une annonce publiée avec un motif visible du loueur ; elle disparaît de la recherche, les réservations déjà acceptées ne changent pas. Elle la rétablit ensuite ; le loueur est prévenu les deux fois.

**B. Villes** : l'opératrice ajoute « Lokossa », désactive une ville sans annonce, change l'ordre de la liste. Une ville désactivée disparaît des choix ; les annonces qui l'utilisent restent publiées.

**C. Réglages** : l'écran montre la commission, les délais (réponse, paiement, annulation, avis, litiges) et les plafonds tels que configurés, en lecture seule.

**D. Journal d'audit** : l'opératrice filtre par type d'action, compte, référence (réservation, litige, virement) et période ; 50 événements par page, du plus récent au plus ancien.

## Cas d'erreur et exceptions

| Étape | Situation | Réponse du système |
| --- | --- | --- |
| 1 | Compte sans rôle `ADMIN` | API 403 |
| 3 | Motif absent | API 400 |
| 3 | L'opératrice suspend son propre compte | API 409 |
| 3 | Compte déjà dans cet état | API 409 |
| A | Annonce qui n'est pas publiée (ou pas suspendue pour un rétablissement) | API 409 |
| B | Ville en double dans le pays | API 409 |

## Règles métier et sécurité

- Le journal d'audit ne se modifie ni ne se supprime, y compris par l'opératrice.
- La fiche d'un compte ne montre jamais de mot de passe, de code ni le numéro complet d'un compte de versement.
- Une suspension pour une raison automatique (assurance expirée, phase 3) et une suspension par l'opératrice se distinguent par leur motif.

**Journal d'audit** : suspension et réactivation d'un compte ou d'une annonce (motif), changements de villes.

## Critères d'acceptation

Vérifiés à la clôture de la phase 9 (tâche 9.8). API : `backend/test/admin-operations.e2e-spec.ts` et `backend/test/admin.e2e-spec.ts` ; écrans : `frontend/src/app/compte/administration/comptes/admin-catalog.test.tsx` ; parcours : `e2e/tests/disputes.spec.ts`.

- [x] Seul un compte `ADMIN` recherche les comptes et les annonces, et voit la fiche d'un compte (rôles, vérification, réservations, annulations sur 90 jours, litiges, signalements).
- [x] Suspendre un compte exige un motif, ferme ses sessions, clôt ses demandes en attente et masque ses annonces ; la réactivation les rend visibles. L'opératrice ne se suspend pas elle-même.
- [x] Suspendre une annonce publiée exige un motif visible du loueur et la retire de la recherche ; la rétablir la remet ; le loueur est prévenu.
- [x] L'opératrice ajoute, active, désactive et ordonne les villes ; un doublon est refusé (409).
- [x] Les réglages s'affichent en lecture seule ; le journal d'audit se filtre et se pagine, sans modification possible.
