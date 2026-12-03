# CU-ADM-02 — Modérer les avis signalés

L'opératrice examine les avis signalés ([CU-AVI-03](CU-AVI-03-signaler-avis.md)) et décide : conserver, masquer un passage ou masquer l'avis. Un avis n'est jamais masqué parce qu'il est négatif. Les règles sont dans [`ADMINISTRATION.md`](../ADMINISTRATION.md) et [`AVIS.md`](../AVIS.md).

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-ADM-02 |
| Acteur principal | L'opératrice (rôle `ADMIN`) |
| Acteurs secondaires | L'auteur de l'avis, la personne notée, ceux qui l'ont signalé (prévenus) |
| Objectif | Retirer ce qui enfreint les règles (insultes, données personnelles, hors sujet, faux avis), et seulement cela |
| Déclencheur | « Avis signalés » dans l'espace d'administration |
| Préconditions | Au moins un signalement non traité |
| Résultat attendu | Signalements clos, avis conservé, en partie masqué ou masqué, personnes prévenues |
| Résultat minimal en cas d'échec | L'avis et ses signalements restent tels quels |

## Parcours

```mermaid
flowchart LR
    A[Avis signalés<br/>du plus ancien] --> B[Avis, motifs,<br/>réservation]
    B --> C{Décision}
    C -- conserver --> D[Avis inchangé]
    C -- "masquer un passage" --> E[Passage remplacé<br/>par la mention de modération]
    C -- masquer --> F[Avis retiré<br/>et hors des moyennes]
    F -- rétablir --> D
```

## Scénario principal

Exemple : un avis sur Koffi cite son numéro de téléphone ; Koffi l'a signalé (« Données personnelles »).

1. L'opératrice ouvre « Avis signalés » : chaque avis signalé apparaît une fois, avec le nombre de signalements, leurs motifs et précisions, le plus ancien en tête.
2. Elle lit l'avis entier, les notes, la personne notée, l'auteur et la réservation (lien vers son historique, et vers le litige s'il y en a un).
3. Elle choisit « Masquer le passage concerné » et sélectionne le numéro.
4. L'API vérifie que le passage figure dans le commentaire et enregistre le commentaire modéré : le passage devient « [passage retiré par la modération] ». Tous les signalements de l'avis sont clos.
5. Partout où l'avis apparaît, le commentaire modéré remplace l'original ; les notes ne changent pas.
6. L'auteur et Koffi sont prévenus ; Koffi, qui avait signalé, reçoit « Votre signalement a été examiné ».

## Variantes

**A. Conserver** : l'avis reste tel quel ; les signalements sont clos ; ceux qui ont signalé sont prévenus.

**B. Masquer l'avis** : l'avis disparaît de la fiche, du profil et de « Mes avis » de la personne notée, et ne compte plus dans les moyennes ; son auteur le voit encore, avec la mention « Masqué par la modération ».

**C. Rétablir** : depuis l'avis masqué (filtre « Masqués »), l'opératrice le rétablit ; il revient dans les moyennes.

**D. Nouveau signalement après une décision** : l'avis revient dans la file avec le seul nouveau signalement.

## Cas d'erreur et exceptions

| Étape | Situation | Réponse du système |
| --- | --- | --- |
| 1 | Compte sans rôle `ADMIN` | API 403 |
| 4 | Passage vide ou absent du commentaire | API 400 |
| 4 | Avis sans signalement ouvert (déjà traité par une autre session) | API 409 |
| 4 | Décision sans motif choisi | API 400 |

## Règles métier et sécurité

- Le commentaire d'origine est conservé en base pour l'historique ; seul le commentaire modéré est montré.
- L'identité de ceux qui ont signalé n'est jamais montrée à l'auteur de l'avis.

**Journal d'audit** : décision (avis, choix, passage masqué), rétablissement.

## Critères d'acceptation

Vérifiés à la clôture de la phase 9 (tâche 9.8). API : `backend/test/admin-operations.e2e-spec.ts` ; écrans : `frontend/src/app/compte/administration/argent/admin-money-reviews.test.tsx` et `frontend/src/components/reviews/review-pages.test.tsx` ; parcours : `e2e/tests/reviews.spec.ts`.

- [x] Seul un compte `ADMIN` voit les avis signalés, regroupés par avis, avec leurs motifs, l'avis entier et la réservation.
- [x] Conserver, masquer un passage ou masquer l'avis clôt tous ses signalements ; un passage absent du commentaire est refusé (400).
- [x] Un passage masqué est remplacé partout par « [passage retiré par la modération] » ; un avis masqué disparaît et ne compte plus dans les moyennes.
- [x] Un avis masqué peut être rétabli et revient dans les moyennes.
- [x] L'auteur, la personne notée et ceux qui ont signalé sont prévenus ; chaque décision est journalisée.
