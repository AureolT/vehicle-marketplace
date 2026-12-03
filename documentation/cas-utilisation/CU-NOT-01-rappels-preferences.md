# CU-NOT-01 — Rappels et choix des e-mails

Les échéances d'une réservation (réponse, paiement, départ, retour) passent moins souvent inaperçues avec un rappel au bon moment. Chacun garde la main sur les e-mails facultatifs, sans jamais perdre ceux qui engagent de l'argent ou la sécurité. Les règles sont dans [`AVIS.md`](../AVIS.md) et [`NOTIFICATIONS.md`](../NOTIFICATIONS.md).

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-NOT-01 |
| Acteur principal | Le système (rappels) ; tout compte (choix des e-mails) |
| Acteurs secondaires | Le locataire ; le propriétaire, ou le titulaire, les gérants et le chauffeur de l'agence |
| Objectif | Prévenir avant chaque échéance, dans l'application et par e-mail, et laisser chacun couper les e-mails facultatifs |
| Déclencheur | Approche d'une échéance ; ouverture de « Notifications » dans le compte ; lien « Ne plus recevoir ces e-mails » |
| Préconditions | Réservation dans le statut concerné au moment du rappel |
| Résultat attendu | Un rappel par échéance et par destinataire ; e-mails facultatifs envoyés selon le choix de chacun |
| Résultat minimal en cas d'échec | Un rappel qui ne peut plus servir (réservation passée à un autre statut) n'est pas envoyé |

## Parcours

```mermaid
flowchart LR
    A[Demande reçue] -- "6 h avant l'expiration" --> B[Rappel au loueur]
    C[Demande acceptée] -- "3 h avant la fin du délai" --> D[Rappel de paiement]
    E[Réservation payée] -- "veille du départ, 18 h" --> F[Rappel aux deux parties]
    G[Location en cours] -- "dernier jour, 8 h" --> H[Rappel du retour]
    I[Notification] --> J{E-mail facultatif<br/>et désactivé ?}
    J -- oui --> K[Application seulement]
    J -- non --> L[Application et e-mail]
```

## Scénario principal

Exemple : Rodrigue demande le RAV4 de « Cotonou Auto Location » du 12 au 18 décembre, le 9 décembre à 10 h.

1. Le 10 décembre à 4 h, la demande expire dans 6 h sans réponse : le titulaire et les gérants reçoivent « Demande en attente : plus que 6 h pour répondre ».
2. Awa accepte à 6 h ; Rodrigue a jusqu'à 18 h pour payer. À 15 h, sans paiement, il reçoit « Paiement attendu avant 18 h ».
3. Il paie. Le 11 décembre à 18 h, il reçoit « Votre location commence demain » (lieu de remise, contact de l'agence) ; le titulaire, les gérants et Sèna, chauffeur affecté, reçoivent « Remise du véhicule demain » avec le lien vers l'état des lieux de départ.
4. Le 18 décembre à 8 h, location en cours : Rodrigue et l'agence reçoivent « Dernier jour de location » (retour du véhicule, état des lieux de retour).
5. Chaque rappel est aussi un e-mail mis en forme, avec un bouton vers la page concernée et, en bas, « Ne plus recevoir les rappels ».
6. Rodrigue ouvre « Notifications », puis « Choix des e-mails » : « Rappels » et « Avis » sont cochés ; les autres familles (compte et sécurité, réservations, paiements, états des lieux) sont affichées comme toujours envoyées. Il décoche « Rappels ».
7. Les rappels suivants n'arrivent plus que dans l'application ; les autres e-mails continuent.

## Variantes

**A. Désinscription depuis un e-mail** : le lien « Ne plus recevoir les rappels » ouvre une page qui désactive cette famille sans connexion (lien signé, propre au compte et à la famille), et permet de la réactiver.

**B. Échéance dépassée avant le rappel** : une demande acceptée, refusée ou retirée avant le rappel ne déclenche rien ; une réservation annulée n'a pas de rappel de départ.

**C. Réservation faite peu avant l'échéance** : une demande pour le lendemain, payée après 18 h la veille, n'a pas de rappel de départ ; un délai de paiement plus court que 3 h n'a pas de rappel de paiement.

**D. Location avec chauffeur sans chauffeur affecté la veille** : le rappel du titulaire et des gérants le signale (« Aucun chauffeur affecté »).

## Cas d'erreur et exceptions

| Étape | Situation | Réponse du système |
| --- | --- | --- |
| 1 à 4 | Rappel planifié deux fois, ou serveur redémarré | Un seul rappel par échéance et par destinataire ; un contrôle périodique rattrape un rappel manqué tant qu'il est utile |
| 5 | Fournisseur d'e-mails indisponible | Nouveaux essais (file d'envoi) ; la notification dans l'application est déjà là |
| 6 | Famille inconnue, ou tentative de couper une famille toujours envoyée | API 400 |
| A | Lien de désinscription modifié ou d'un autre compte | « Lien invalide » ; rien ne change (400) |

## Règles métier et sécurité

- Aucun rappel par SMS ; le SMS reste réservé aux codes.
- Les e-mails qui engagent de l'argent, la sécurité du compte ou une décision sur une réservation ne peuvent pas être coupés.
- Le lien de désinscription est signé avec un secret du serveur et ne donne accès à rien d'autre ; il ne contient ni l'adresse e-mail ni le nom.
- La notification dans l'application est toujours enregistrée, quel que soit le choix d'e-mail.

**Journal d'audit** : changement du choix des e-mails (famille, activée ou non, depuis le compte ou depuis un lien).

## Critères d'acceptation

Vérifiés à la clôture de la phase 8 (tâche 8.8). API : `backend/test/reminders.e2e-spec.ts`, `backend/src/reminders/reminder-rules.spec.ts` et `backend/src/notifications/email-template.spec.ts` ; écrans : `frontend/src/app/compte/notifications/e-mails/email-preferences.test.tsx` ; parcours : `e2e/tests/reviews.spec.ts`.

- [x] Le loueur est relancé 6 h avant l'expiration d'une demande sans réponse ; le locataire 3 h avant la fin du délai de paiement ; les deux la veille du départ à 18 h et le dernier jour à 8 h (heure du Bénin).
- [x] Un rappel n'est envoyé qu'une fois par échéance et par destinataire, et jamais si la réservation a changé de statut entre-temps.
- [x] Les e-mails sont mis en forme (HTML et texte), avec un bouton vers la page concernée.
- [x] Un compte coupe ou rétablit les e-mails « rappels » et « avis » depuis son compte ou par le lien signé d'un e-mail ; les autres familles ne se coupent pas (400).
- [x] Une famille coupée n'envoie plus d'e-mail, mais la notification reste dans l'application.
- [x] Aucun SMS n'est envoyé pour un rappel.
