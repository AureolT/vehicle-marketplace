# CU-AVI-03 — Signaler un avis

Un avis ne peut pas être modifié ni supprimé par la personne notée ; s'il enfreint les règles, elle le signale et l'opératrice décide. Un avis n'est jamais masqué parce qu'il est négatif. Les règles sont dans [`AVIS.md`](../AVIS.md).

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-AVI-03 |
| Acteur principal | La personne notée, ou un compte connecté qui lit un avis public |
| Acteurs secondaires | L'opératrice (décision, écran en phase 9) |
| Objectif | Retirer un avis injurieux, hors sujet, faux ou qui contient des données personnelles |
| Déclencheur | « Signaler » sous un avis publié |
| Préconditions | Être connecté ; avis publié et visible par ce compte ; pas déjà signalé par ce compte |
| Résultat attendu | Signalement enregistré pour l'opératrice ; l'auteur du signalement voit « Signalé » |
| Résultat minimal en cas d'échec | Rien n'est enregistré ; le message dit pourquoi |

## Parcours

```mermaid
flowchart LR
    A[Avis publié] --> B[Signaler<br/>motif et précision]
    B --> C[Signalement enregistré<br/>avis toujours visible]
    C --> D[Décision de l'opératrice<br/>phase 9]
    D --> E[Conservé, passage masqué<br/>ou avis masqué]
```

## Scénario principal

Exemple : un avis sur Koffi cite son numéro de téléphone (écrit avec des espaces, il a échappé au contrôle à l'envoi).

1. Sur son profil public, Koffi clique sur « Signaler » sous l'avis.
2. Il choisit le motif « Données personnelles » et précise « Mon numéro est dans le texte » (facultatif, 500 caractères au plus).
3. L'API vérifie qu'il est connecté, que l'avis est publié et visible pour lui, et qu'il ne l'a pas déjà signalé ; elle enregistre le signalement.
4. L'avis reste visible ; sous l'avis, Koffi voit « Vous avez signalé cet avis ».
5. L'opératrice voit le signalement dans « Avis signalés » (phase 9), avec l'avis, la réservation et les signalements reçus. Elle conserve l'avis, masque le passage ou masque l'avis entier ; l'auteur et la personne notée sont prévenus de sa décision.

## Variantes

**A. Avis sur un locataire** : Rodrigue signale un avis reçu depuis son compte ; seuls lui et les loueurs qui voient son profil peuvent le signaler.

**B. Plusieurs signalements** : chaque compte signale une fois ; l'opératrice voit leur nombre.

## Cas d'erreur et exceptions

| Étape | Situation | Réponse du système |
| --- | --- | --- |
| 1 | Visiteur non connecté | « Signaler » mène à la connexion |
| 3 | Avis non publié, masqué ou invisible pour ce compte | API 404 |
| 3 | Avis déjà signalé par ce compte | API 409 |
| 3 | Motif absent ou inconnu, précision trop longue | API 400 |
| 3 | L'auteur signale son propre avis | API 409 |
| 3 | Plus de 20 signalements en une heure par le même compte | API 429 |

## Règles métier et sécurité

- Un signalement ne masque rien par lui-même : seule la décision de l'opératrice le fait.
- Motifs : propos injurieux, données personnelles, hors sujet (ne parle pas de la location), faux avis.
- L'identité de qui signale n'est pas montrée à l'auteur de l'avis.

**Journal d'audit** : signalement (avis, motif), puis décision de l'opératrice (phase 9).

## Critères d'acceptation

Vérifiés à la clôture de la phase 8 (tâche 8.8). API : `backend/test/review-pages.e2e-spec.ts` ; écrans : `frontend/src/components/reviews/review-pages.test.tsx` ; parcours : `e2e/tests/reviews.spec.ts`.

- [x] Un compte connecté signale un avis publié visible pour lui, une fois (409 ensuite) ; l'auteur ne signale pas son propre avis.
- [x] Un motif de la liste est obligatoire (400 sinon) ; plus de 20 signalements par heure sont refusés (429).
- [x] L'avis reste visible après un signalement, et le compte voit qu'il l'a signalé.
- [x] Les signalements sont enregistrés avec leur motif pour l'opératrice et inscrits au journal d'audit.
