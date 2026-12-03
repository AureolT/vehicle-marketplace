# CU-AVI-01 — Laisser un avis

Après une location terminée, le locataire note le loueur et son véhicule, et le loueur note le locataire. Les deux avis sont publiés ensemble, pour que personne n'écrive en réaction à l'autre. Les règles sont dans [`AVIS.md`](../AVIS.md).

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-AVI-01 |
| Acteur principal | Le locataire, ou le loueur (propriétaire particulier, titulaire ou gérant de l'agence) |
| Acteurs secondaires | Le système (invitation, rappel, publication à l'échéance) |
| Objectif | Donner un avis honnête sur la location, publié sans que l'autre partie l'ait lu avant d'écrire le sien |
| Déclencheur | La location passe « terminée » ([CU-EDL-02](CU-EDL-02-etat-des-lieux-retour.md)) |
| Préconditions | Réservation terminée après un état des lieux de départ signé ; moins de 14 jours depuis la fin ; pas encore d'avis de ce côté |
| Résultat attendu | Avis enregistré ; publié avec celui de l'autre partie, ou seul à la fin des 14 jours ; la personne notée est prévenue |
| Résultat minimal en cas d'échec | Rien n'est enregistré ; le formulaire garde la saisie et dit ce qui ne va pas |

## Parcours

```mermaid
flowchart LR
    A[Location terminée] --> B[Invitation<br/>application et e-mail]
    B --> C[Notes et commentaire]
    C --> D{L'autre a déjà écrit ?}
    D -- oui --> E[Les deux avis publiés]
    D -- non --> F[Avis en attente<br/>non visible]
    F -- "l'autre écrit" --> E
    F -- "14 jours" --> G[Publié seul]
```

## Scénario principal

Exemple : Rodrigue a loué le Toyota RAV4 de « Cotonou Auto Location » du 12 au 18 décembre ; l'état des lieux de retour est accepté le 18 décembre à 17 h.

1. Rodrigue et l'agence (titulaire et gérants) reçoivent « Comment s'est passée votre location ? », dans l'application et par e-mail, avec un lien vers la réservation.
2. Rodrigue ouvre « Laisser un avis » : rappel du véhicule, de l'agence et du mois de la location, et du fonctionnement (« publié en même temps que celui de l'agence, ou 14 jours après la fin de la location »).
3. Il donne une note générale de 5 étoiles, 5 pour l'état du véhicule, 4 pour la ponctualité de la remise, 5 pour la communication, et écrit un commentaire.
4. Il envoie. L'API vérifie qu'il est le locataire, que la location est terminée depuis moins de 14 jours, qu'il n'a pas déjà écrit, que les notes vont de 1 à 5 et que le commentaire ne contient ni numéro, ni e-mail, ni lien.
5. L'avis est enregistré, non publié. La réservation affiche « Votre avis est envoyé : il sera publié avec celui de l'agence, au plus tard le 1er janvier ».
6. Le 20 décembre, Awa, gérante, note Rodrigue (5, soin du véhicule 5, ponctualité 5, communication 4) avec un commentaire.
7. Les deux avis sont publiés à cet instant. Rodrigue et l'agence reçoivent « Nouvel avis » ; chacun lit maintenant l'avis de l'autre.
8. L'avis de Rodrigue apparaît sur la fiche du RAV4 et sur le profil public de l'agence ; celui d'Awa sur le profil de Rodrigue, visible des loueurs qui recevront ses demandes ([CU-AVI-02](CU-AVI-02-consulter-avis.md)).

## Variantes

**A. Une seule partie écrit** : le 25 décembre (7 jours après la fin), l'agence n'a pas écrit et reçoit un rappel. Le 1er janvier à 17 h, l'avis de Rodrigue est publié seul ; l'agence ne peut plus écrire et le formulaire n'est plus proposé.

**B. Personne n'écrit** : un rappel à chacun au 7e jour, puis plus rien ; aucun avis.

**C. Propriétaire particulier** : Koffi écrit lui-même l'avis sur le locataire ; l'avis du locataire porte sur Koffi et son véhicule.

**D. Location avec chauffeur** : le locataire note l'agence ; la note « état du véhicule » reste demandée, la « ponctualité de la remise » vaut pour le chauffeur. Le chauffeur n'écrit pas d'avis.

**E. Retenue contestée** : la location est terminée, les avis sont possibles ; le litige suit son cours à part (phase 9).

**F. Deux gérants en même temps** : le premier envoi compte ; le second reçoit 409 et voit l'avis de l'agence déjà envoyé.

## Cas d'erreur et exceptions

| Étape | Situation | Réponse du système |
| --- | --- | --- |
| 2, 4 | Réservation annulée, expirée, ou pas encore terminée | Pas de formulaire ; API 409 |
| 2, 4 | Plus de 14 jours après la fin | « Le délai pour laisser un avis est passé » ; API 409 |
| 4 | Avis déjà envoyé de ce côté | API 409 |
| 4 | Note hors de 1 à 5, ou note manquante | API 400, champ en erreur |
| 4 | Commentaire de plus de 1 000 caractères | API 400 |
| 4 | Commentaire avec un numéro de téléphone, une adresse e-mail ou un lien | « Retirez les coordonnées et les liens : les échanges passent par Dohoun » ; API 400 |
| 4 | Compte qui n'est pas partie de la réservation, ou chauffeur | API 404 |
| 7 | Envoi du second avis et fin des 14 jours au même moment | Un seul résultat : les avis écrits sont publiés une fois, la personne notée prévenue une fois |

## Règles métier et sécurité

- Seules les parties d'une location qui a eu lieu peuvent noter : pas d'avis sur une réservation annulée ou jamais commencée.
- Un avis par côté et par réservation, garanti par la base.
- Un avis non publié n'est montré qu'à son auteur (et à son agence) ; l'API ne renvoie jamais à l'autre partie un avis non publié.
- Un avis envoyé n'est plus modifiable : seule l'opératrice peut le masquer, en tout ou en partie, après un signalement ([CU-AVI-03](CU-AVI-03-signaler-avis.md)).
- Invitations, rappels et publications passent par l'application et l'e-mail, jamais par SMS ; les e-mails de cette famille peuvent être désactivés ([CU-NOT-01](CU-NOT-01-rappels-preferences.md)).

**Journal d'audit** : envoi d'un avis (réservation, côté, note générale), publication (ensemble ou à l'échéance).

## Critères d'acceptation

Vérifiés à la clôture de la phase 8 (tâche 8.8). API : `backend/test/reviews.e2e-spec.ts` et `backend/test/reviews-model.e2e-spec.ts` ; écrans : `frontend/src/components/reviews/reviews.test.tsx` ; parcours : `e2e/tests/reviews.spec.ts`.

- [x] Seules les parties d'une réservation terminée après un départ signé écrivent un avis, dans les 14 jours ; un chauffeur, un autre compte ou une réservation annulée reçoivent 404 ou 409.
- [x] Un seul avis par côté et par réservation (409 au second, y compris entre deux gérants).
- [x] Notes de 1 à 5 obligatoires ; un commentaire avec un numéro, une adresse e-mail ou un lien est refusé (400).
- [x] Un avis reste invisible de l'autre partie et du public jusqu'à sa publication.
- [x] Les deux avis sont publiés ensemble à l'envoi du second ; un avis seul est publié à la fin des 14 jours, une seule fois même si les deux arrivent ensemble.
- [x] Les deux parties sont invitées à la fin de la location, relancées au 7e jour si elles n'ont pas écrit, et la personne notée est prévenue de la publication.
