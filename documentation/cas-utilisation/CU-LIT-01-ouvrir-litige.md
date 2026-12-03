# CU-LIT-01 — Ouvrir et suivre un litige

Quand la location se passe mal et que les parties ne s'accordent pas, l'une d'elles ouvre un litige depuis la réservation ; Dohoun tranche à partir des états des lieux, du contrat et des échanges. Une retenue sur la caution contestée ouvre un litige d'elle-même. Les règles sont dans [`ADMINISTRATION.md`](../ADMINISTRATION.md).

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-LIT-01 |
| Acteur principal | Une partie de la réservation : le locataire ; le propriétaire, ou le titulaire ou un gérant de l'agence |
| Acteurs secondaires | L'autre partie ; l'opératrice ([CU-LIT-02](CU-LIT-02-trancher-litige.md)) |
| Objectif | Faire trancher un désaccord sur la location ou sur la caution |
| Déclencheur | « Signaler un problème » sur la réservation, ou la contestation d'une retenue ([CU-EDL-02](CU-EDL-02-etat-des-lieux-retour.md)) |
| Préconditions | Réservation en cours, ou terminée depuis moins de 7 jours ; pour un locataire absent : réservation confirmée, heure du départ passée, état des lieux de départ non signé. Aucun autre litige ouvert sur la réservation |
| Résultat attendu | Litige ouvert avec une référence, l'autre partie prévenue, l'argent concerné bloqué jusqu'à la décision |
| Résultat minimal en cas d'échec | Rien n'est ouvert ; le message dit pourquoi |

## Parcours

```mermaid
flowchart LR
    A[Réservation] --> B[Signaler un problème<br/>motif, description, photos]
    B --> C[Litige ouvert<br/>LIT-…]
    C --> D[L'autre partie répond<br/>sous 48 h]
    D --> E[Échanges avec l'opératrice]
    E --> F[Décision<br/>CU-LIT-02]
    C -- retrait --> G[Clos sans décision]
```

## Scénario principal

Exemple : pendant la location du Toyota RAV4 de « Cotonou Auto Location », le véhicule tombe en panne le troisième jour ; Rodrigue le rend et demande un remboursement des jours perdus.

1. Sur sa réservation, Rodrigue clique sur « Signaler un problème ».
2. Il choisit le motif « Véhicule non conforme ou en panne », décrit ce qui s'est passé (2 000 caractères au plus) et ajoute deux photos du tableau de bord.
3. L'API vérifie qu'il est partie de la réservation, que la location est en cours ou terminée depuis moins de 7 jours et qu'aucun litige n'est ouvert ; elle crée le litige `LIT-7Q2K9M`, avec l'échéance de réponse (48 h) et la date de décision visée (5 jours).
4. Les versements de la réservation pas encore partis attendent la décision.
5. Le titulaire et les gérants de l'agence sont prévenus dans l'application et par e-mail ; ils voient le litige sur la réservation.
6. Mme Houénou, la titulaire, répond dans le fil avec une photo du carnet d'entretien.
7. Rodrigue et l'agence suivent l'avancement (« Signalement reçu », « Réponse du loueur », « Analyse par Dohoun », « Décision ») et les messages de l'opératrice, jusqu'à la décision ([CU-LIT-02](CU-LIT-02-trancher-litige.md)).

## Variantes

**A. Retenue contestée** : Rodrigue conteste une retenue de 40 000 FCFA au retour. Le litige « Désaccord sur la caution » s'ouvre de lui-même, avec sa contestation comme premier message et le montant contesté ; la retenue reste conservée. Si un litige était déjà ouvert sur la réservation, la retenue s'y ajoute.

**B. Locataire absent** : à l'heure du départ, Rodrigue ne vient pas. Le gérant ouvre un litige « Locataire absent au départ » ; Rodrigue est prévenu et peut répondre.

**C. Litige ouvert par le loueur** : avant la restitution de la caution, la caution entière attend la décision.

**D. Pas de réponse** : 48 h sans réponse de l'autre partie, le litige passe en analyse.

**E. Retrait** : Rodrigue retire son litige avant la décision ; les versements bloqués repartent et l'agence est prévenue. Retirer un désaccord sur la caution vaut acceptation de la retenue, versée au loueur.

**F. Message** : chaque participant écrit dans le fil (texte, jusqu'à 5 photos ou PDF) ; les autres sont prévenus.

## Cas d'erreur et exceptions

| Étape | Situation | Réponse du système |
| --- | --- | --- |
| 1 | Compte qui n'est pas partie de la réservation, ou chauffeur | API 404 |
| 3 | Réservation pas encore commencée, annulée, refusée ou expirée | API 409 : avant le départ, c'est une annulation |
| 3 | Plus de 7 jours après la fin de la location | API 409 |
| 3 | Un litige est déjà ouvert sur la réservation | API 409, avec le lien vers ce litige |
| 3 | « Locataire absent » par le locataire, avant l'heure du départ, ou après la signature du départ | API 409 |
| 2 | Motif absent, description vide ou trop longue, fichier d'un autre type ou trop lourd | Message sous le champ, API 400 |
| F | Message dans un litige tranché ou retiré | API 409 |
| F | Plus de 30 messages en une heure par le même compte | API 429 |
| E | Retrait par l'autre partie, ou après la décision | API 403 ou 409 |

## Règles métier et sécurité

- Un litige et ses pièces ne sont visibles que des parties de la réservation et de l'opératrice ; liens de lecture signés valables 5 minutes.
- Le chauffeur ne voit pas les litiges.
- Les messages ne se modifient ni ne se suppriment.
- Ouvrir un litige ne change pas le statut de la réservation : la location et les états des lieux continuent.

**Journal d'audit** : ouverture (motif, automatique ou non), retrait, et chaque blocage ou déblocage d'argent.

## Critères d'acceptation

Vérifiés à la clôture de la phase 9 (tâche 9.8). API : `backend/test/disputes.e2e-spec.ts`, `backend/test/disputes-model.e2e-spec.ts` et `backend/src/disputes/dispute-rules.spec.ts` ; écrans : `frontend/src/components/disputes/disputes.test.tsx` ; parcours : `e2e/tests/disputes.spec.ts`.

- [x] Seules les parties d'une réservation en cours ou terminée depuis moins de 7 jours ouvrent un litige, un seul à la fois ; le chauffeur et les autres comptes reçoivent 404, les autres cas 409.
- [x] Le loueur signale un locataire absent après l'heure du départ tant que le départ n'est pas signé.
- [x] Une retenue contestée ouvre un litige « Désaccord sur la caution », ou s'ajoute au litige ouvert.
- [x] Un litige du locataire fait attendre les versements non partis ; un litige du loueur fait attendre la caution non rendue ; un retrait les libère.
- [x] L'autre partie est prévenue de l'ouverture, chaque participant des messages des autres, et le litige passe en analyse 48 h sans réponse.
- [x] Messages et pièces ne sont lus que par les parties et l'opératrice ; 30 messages par heure au plus.
