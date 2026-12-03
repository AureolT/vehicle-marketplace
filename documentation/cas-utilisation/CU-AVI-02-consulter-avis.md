# CU-AVI-02 — Consulter les avis et les profils

Les avis publiés rendent la confiance visible : sur la fiche d'une annonce et le profil public du loueur pour les locataires, sur le profil du locataire pour les loueurs qui reçoivent sa demande. Les règles sont dans [`AVIS.md`](../AVIS.md).

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-AVI-02 |
| Acteur principal | Un visiteur ou un locataire (avis sur les loueurs) ; un loueur (avis sur un locataire) |
| Acteurs secondaires | — |
| Objectif | Choisir un véhicule, ou répondre à une demande, en connaissant l'expérience des autres |
| Déclencheur | Ouverture d'une fiche d'annonce, d'un profil public ou d'une demande reçue |
| Préconditions | Avis sur les loueurs : aucune (consultation sans compte). Avis sur un locataire : être le loueur d'une de ses demandes |
| Résultat attendu | Avis publiés, du plus récent au plus ancien, avec la note moyenne dès 3 avis |
| Résultat minimal en cas d'échec | La fiche ou la demande s'affiche sans les avis, avec un message |

## Parcours

```mermaid
flowchart LR
    A[Recherche] --> B[Fiche de l'annonce<br/>note et avis du véhicule]
    B --> C[Profil public du loueur<br/>note, véhicules, tous les avis]
    D[Demande reçue] --> E[Profil du locataire<br/>note et avis des loueurs]
```

## Scénario principal

Exemple : Fifamè cherche une voiture à Cotonou ; plus tard, Koffi reçoit une demande de Rodrigue.

1. Dans les résultats de recherche, chaque annonce affiche la note moyenne du véhicule et le nombre d'avis (« 4,8 · 23 avis »), ou « Nouveau » sous 3 avis.
2. Fifamè ouvre la fiche du RAV4 : section « Avis des locataires » avec la note moyenne, la moyenne de chaque critère, et les avis (prénom et initiale de l'auteur, mois de la location, notes, commentaire), 10 par page.
3. Elle clique sur le nom de l'agence : profil public de « Cotonou Auto Location » avec ses badges de vérification, son ancienneté, le nombre de locations terminées, la note moyenne sur tous ses véhicules, ses annonces publiées et tous ses avis.
4. Pour un propriétaire particulier, le profil public montre son prénom et l'initiale de son nom, ses badges, son ancienneté, ses locations, sa note, ses annonces et ses avis.
5. Koffi ouvre la demande de Rodrigue : à côté des vérifications et des locations terminées, la note moyenne de Rodrigue comme locataire et les avis des loueurs précédents.
6. Rodrigue voit, dans son compte, les avis publiés qu'il a reçus et ceux qu'il a écrits.

## Variantes

**A. Avis masqué par l'opératrice** : il n'apparaît plus et ne compte plus dans la moyenne ; un passage masqué est remplacé par « [passage retiré par la modération] » ([CU-AVI-03](CU-AVI-03-signaler-avis.md)).

**B. Annonce retirée ou suspendue** : ses avis restent sur le profil public du loueur, pas sur une fiche qui n'est plus publique.

**C. Compte suspendu** : son profil public n'est plus accessible (404) ; ses avis écrits restent, signés de son prénom et de son initiale.

## Cas d'erreur et exceptions

| Étape | Situation | Réponse du système |
| --- | --- | --- |
| 3, 4 | Profil d'un compte qui n'est pas loueur, d'une agence non vérifiée ou d'un compte suspendu | API 404 |
| 5 | Avis d'un locataire demandés par un compte qui n'a pas reçu de demande de sa part | API 404 |
| 2 | Page au-delà de la dernière | Liste vide |

## Règles métier et sécurité

- Avis sur les loueurs publics ; avis sur les locataires visibles du seul locataire et de ses loueurs.
- Un profil public ne montre ni le nom complet, ni le téléphone, ni l'e-mail, ni la plaque des véhicules.
- Seuls les avis publiés et non masqués sont renvoyés et comptent dans les moyennes.
- La moyenne n'est montrée qu'à partir de 3 avis, pour qu'un seul avis ne fasse pas la réputation.

**Journal d'audit** : aucun (consultation).

## Critères d'acceptation

Vérifiés à la clôture de la phase 8 (tâche 8.8). API : `backend/test/review-pages.e2e-spec.ts` et `backend/test/listings.e2e-spec.ts` ; écrans : `frontend/src/components/reviews/review-pages.test.tsx` ; parcours : `e2e/tests/reviews.spec.ts`.

- [x] La fiche d'une annonce et les résultats de recherche montrent la note moyenne du véhicule à partir de 3 avis publiés, « Nouveau » avant.
- [x] Le profil public d'un propriétaire ou d'une agence vérifiée montre ses badges, ses locations terminées, sa note, ses annonces publiées et ses avis, sans nom complet, téléphone, e-mail ni plaque ; 404 pour un autre compte.
- [x] Un loueur voit la note et les avis d'un locataire qui lui a envoyé une demande ; les autres comptes reçoivent 404.
- [x] Un avis non publié ou masqué n'apparaît nulle part et ne compte dans aucune moyenne.
