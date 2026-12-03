# CU-ADM-01 — Tableau de bord et files de travail

L'opératrice voit d'un coup d'œil ce qui attend une action et l'activité du mois. Chaque file mène à son écran. Les règles sont dans [`ADMINISTRATION.md`](../ADMINISTRATION.md).

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-ADM-01 |
| Acteur principal | L'opératrice (rôle `ADMIN`) |
| Objectif | Savoir quoi traiter en premier |
| Déclencheur | « Administration » dans le compte |
| Préconditions | Être connecté avec le rôle `ADMIN` |
| Résultat attendu | Files avec leur nombre et leur ancienneté, chiffres du mois |
| Résultat minimal en cas d'échec | Message d'erreur ; aucune donnée d'un autre écran n'est touchée |

## Parcours

```mermaid
flowchart LR
    A[Administration] --> B[Tableau de bord]
    B --> C[Vérifications<br/>identités, agences, véhicules]
    B --> D[Litiges<br/>CU-LIT-02]
    B --> E[Avis signalés<br/>CU-ADM-02]
    B --> F[Versements et paiements<br/>CU-ADM-03]
    B --> G[Comptes, annonces, villes,<br/>réglages, journal]
```

## Scénario principal

1. L'opératrice ouvre « Administration » ; le menu de l'espace montre Tableau de bord, Vérifications, Litiges, Avis signalés, Versements, Comptes, Annonces, Villes, Réglages et Journal d'audit.
2. Le tableau de bord montre les files : identités et permis à vérifier, agences à vérifier, véhicules à contrôler (avec l'ancienneté du plus ancien dossier), litiges ouverts (avec la prochaine décision due), avis signalés, versements à traiter et paiements mis de côté.
3. Il montre les chiffres du mois en cours (heure du Bénin) : réservations confirmées, montants payés, commission de Dohoun, annonces publiées (dont celles d'agences).
4. Une file vide affiche « Rien à traiter » ; une file en retard (décision de litige dépassée, versement à corriger) est mise en avant.
5. Un clic sur une file ouvre son écran, trié du plus urgent au moins urgent.

## Cas d'erreur et exceptions

| Étape | Situation | Réponse du système |
| --- | --- | --- |
| 1 | Compte sans rôle `ADMIN` | API 403 ; « Administration » n'apparaît pas et l'adresse renvoie vers le compte |
| 1 | Session expirée | Retour à la connexion, puis au tableau de bord |

## Règles métier et sécurité

- Les chiffres sont calculés par le serveur à partir des réservations et du journal des mouvements, jamais saisis.
- Le tableau de bord ne montre aucune donnée personnelle : des nombres, des anciennetés et des liens.

## Critères d'acceptation

Vérifiés à la clôture de la phase 9 (tâche 9.8). API : `backend/test/admin-operations.e2e-spec.ts` ; écrans : `frontend/src/app/compte/administration/litiges/admin-disputes.test.tsx` ; parcours : `e2e/tests/disputes.spec.ts`.

- [x] Seul un compte `ADMIN` accède au tableau de bord et au menu de l'espace (403 sinon).
- [x] Chaque file donne son nombre et l'ancienneté de son plus ancien élément ; les litiges donnent la prochaine décision due.
- [x] Les chiffres du mois correspondent aux réservations confirmées, aux paiements reçus et aux commissions du mois.
- [x] Une file vide dit « Rien à traiter » ; une file en retard est mise en avant.
