# CU-PAI-04 — Compte de versement

Le propriétaire particulier, ou le titulaire d'une agence, indique où recevoir ses versements ([CU-PAI-03](CU-PAI-03-versement.md)). Comme c'est la cible d'un détournement d'argent, tout changement exige un code SMS et prévient le titulaire.

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-PAI-04 |
| Acteur principal | Le propriétaire particulier, ou le titulaire de l'agence |
| Objectif | Enregistrer ou changer le compte Mobile Money qui reçoit les versements, en toute sécurité |
| Déclencheur | « Mes versements » → « Ajouter un compte » ou « Modifier » ; lien d'un message « En attente de votre compte de versement » |
| Préconditions | Compte connecté avec un numéro vérifié ; propriétaire avec au moins une annonce, ou titulaire d'une agence |
| Résultat attendu | Compte de versement enregistré ; titulaire prévenu ; versements en attente relancés |
| Résultat minimal en cas d'échec | L'ancien compte reste en place, inchangé |

## Scénario principal

Exemple : Mme Houénou, titulaire de « Cotonou Auto Location », enregistre le compte de l'agence.

1. Dans « Mes versements », elle clique sur « Ajouter un compte de versement ».
2. Elle choisit le réseau (MTN Mobile Money, Moov Money ou Celtiis Cash), saisit le numéro (+229) et le nom du titulaire du compte Mobile Money.
3. Elle clique sur « Recevoir un code ». Un code est envoyé **par SMS sur son numéro vérifié** (celui de son compte Dohoun, pas le numéro saisi).
4. Elle saisit le code et confirme.
5. Le compte de versement est enregistré pour l'agence. Mme Houénou reçoit une notification et un e-mail « Compte de versement modifié », avec le numéro masqué et un lien pour réagir si ce n'était pas elle.
6. Les versements en attente partent vers ce compte après le délai de sécurité (24 h, réglage `PAYOUT_ACCOUNT_HOLD_HOURS`), sauf pour un tout premier compte, qui sert tout de suite.

## Variantes

**A. Propriétaire particulier** : mêmes étapes ; le compte est le sien.

**B. Changement de compte** : mêmes étapes ; l'ancien numéro reste dans l'historique ; les versements créés ensuite attendent 24 h avant de partir vers le nouveau compte.

**C. Versements bloqués « À corriger »** : après un refus définitif de l'ancien compte, le nouveau compte relance ces versements.

## Cas d'erreur et exceptions

| Étape | Situation | Réponse du système |
| --- | --- | --- |
| 1 | Un gérant ou un chauffeur de l'agence ouvre la page ou appelle l'API | API 403 ; l'onglet n'apparaît pas pour eux |
| 1 | Compte sans numéro vérifié | Le numéro doit d'abord être vérifié par SMS |
| 2 | Numéro invalide, d'un autre pays, ou réseau non accepté | Message sous le champ, API 400 |
| 4 | Code erroné, expiré, ou trop d'essais | Mêmes règles que les autres codes SMS (essais limités, attente avant un nouvel envoi) |
| 4 | Code demandé trop souvent | API 429 |

## Règles métier et sécurité

- Le compte, l'historique des versements et les relevés ne sont visibles **que** par le propriétaire particulier ou le titulaire de l'agence ([`AGENCES.md`](../AGENCES.md)).
- Le code est envoyé sur le numéro vérifié du titulaire, jamais sur le numéro saisi : quelqu'un qui a volé la session ne peut pas valider un changement.
- Chaque changement prévient le titulaire dans l'application et par e-mail (le code, lui, est le seul SMS).
- Les versements attendent 24 h après un changement : le titulaire a le temps de réagir.
- Les numéros sont masqués partout sauf dans le formulaire de modification.
- Au lancement, seuls les comptes Mobile Money sont acceptés ; les comptes bancaires viendront si l'agrégateur permet de les créditer par l'API.

**Journal d'audit** : chaque ajout et chaque changement (ancien et nouveau numéros masqués, auteur).

## Critères d'acceptation

Vérifiés à la clôture de la phase 6 (tâche 6.8). API : `backend/test/payouts.e2e-spec.ts` ; écrans : `frontend/src/app/compte/versements/payouts-page.test.tsx` ; parcours : `e2e/tests/payment.spec.ts`.

- [x] Le titulaire enregistre un compte Mobile Money après un code SMS reçu sur son numéro vérifié ; il est prévenu dans l'application et par e-mail.
- [x] Un gérant ou un chauffeur reçoit 403 sur le compte de versement et les versements de l'agence.
- [x] Un code erroné ou expiré n'enregistre rien et laisse l'ancien compte en place.
- [x] Après un changement, les nouveaux versements attendent 24 h ; un premier compte sert tout de suite.
- [x] Les versements « À corriger » repartent vers le nouveau compte.
- [x] Chaque ajout ou changement crée une entrée dans le journal d'audit.
