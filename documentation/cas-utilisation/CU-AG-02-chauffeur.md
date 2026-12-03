# CU-AG-02 — Chauffeur d'agence

Une agence invite ses chauffeurs, puis affecte l'un d'eux à chaque location avec chauffeur. Le chauffeur ne voit que ses missions : jamais les demandes, les prix, les autres réservations ni l'administration de l'agence.

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-AG-02 |
| Acteurs principaux | Le titulaire ou un gérant de l'agence ; le chauffeur |
| Acteurs secondaires | Le locataire d'une location avec chauffeur ; le service d'envoi de SMS (invitation) |
| Objectif | Chaque location avec chauffeur d'une agence a un chauffeur identifié, disponible et vérifié |
| Déclencheurs | « Inviter un chauffeur » dans l'espace de l'agence ; « Affecter un chauffeur » sur une réservation avec chauffeur |
| Préconditions | Agence vérifiée ; pour l'affectation, réservation avec chauffeur acceptée ou payée, avant le départ |
| Résultat attendu | Chauffeur membre de l'agence (rôle `DRIVER`), affecté à la réservation et prévenu |
| Résultat minimal en cas d'échec | Aucune affectation ; la réservation reste sans chauffeur et l'agence le voit |

## Parcours

```mermaid
flowchart LR
    A[Titulaire ou gérant<br/>invite par numéro] --> B[SMS d'invitation<br/>valable 7 jours]
    B --> C[Le chauffeur accepte<br/>compte avec ce numéro]
    C --> D[Rôle Chauffeur<br/>dans l'agence]
    D --> E[Réservation avec chauffeur<br/>acceptée ou payée]
    E --> F{Chauffeur libre<br/>et permis vérifié ?}
    F -- oui --> G[Affecté<br/>mission visible, prévenu]
    F -- non --> H[Affectation refusée<br/>motif affiché]
```

## Scénario principal

Exemple : Awa, gérante de « Cotonou Auto Location », affecte Sèna à la location avec chauffeur de Rodrigue du 12 au 18 décembre.

**A. Invitation**

1. Awa ouvre l'équipe de l'agence et choisit « Inviter un chauffeur ». Elle saisit le numéro de Sèna (chiffres uniquement, +229 par défaut).
2. Le système crée une invitation valable 7 jours et envoie un SMS à Sèna (même flux et mêmes plafonds que l'invitation d'un gérant).
3. Sèna ouvre le lien. S'il n'a pas de compte, il s'inscrit avec ce numéro (inscription courte, sans la question « Que souhaitez-vous faire ? »).
4. Sèna accepte. Il reçoit le rôle Chauffeur ; son profil affiche le badge « Chauffeur — Cotonou Auto Location » et son menu n'a qu'un onglet en plus : « Mes missions ».

**B. Affectation**

5. Sur la réservation de Rodrigue (avec chauffeur, acceptée), Awa choisit « Affecter un chauffeur ». La liste ne propose que les chauffeurs de l'agence, avec pour chacun : permis vérifié ou non, libre ou déjà en mission sur ces dates.
6. Elle choisit Sèna. Le système vérifie que Sèna est chauffeur de l'agence, que son permis est vérifié et qu'il n'a pas d'autre mission sur ces dates, puis l'affecte.
7. Sèna est prévenu dans l'application et par e-mail : « Nouvelle mission », avec le véhicule, les dates et le quartier de remise.
8. La mission apparaît dans « Mes missions ».

**C. Mission**

9. Avant le paiement, Sèna voit : le véhicule (marque, modèle, couleur, immatriculation), les dates, la ville et le quartier de remise, le prénom et l'initiale du locataire.
10. Une fois la réservation payée, il voit aussi le nom complet et le téléphone du locataire, pour organiser la prise en charge.
11. Il ne voit jamais les prix, la caution, les commissions, les autres réservations ni les demandes.

## Variantes

- **Changer de chauffeur** : avant le départ, le titulaire ou un gérant affecte un autre chauffeur ; l'ancien et le nouveau sont prévenus.
- **Retirer le chauffeur** : avant le départ ; le chauffeur est prévenu, la réservation redevient « sans chauffeur affecté ».
- **Annulation ou expiration** de la réservation : la mission disparaît et le chauffeur est prévenu.
- **Le chauffeur quitte l'agence ou en est retiré** : il est retiré de ses missions à venir ; le titulaire et les gérants sont prévenus pour affecter quelqu'un d'autre.
- **Propriétaire particulier** qui propose le chauffeur : il conduit lui-même ou s'organise ; pas de rôle Chauffeur hors agence.

## Cas d'erreur et exceptions

| Étape | Situation | Réponse du système |
| --- | --- | --- |
| 1 | Invitation par une autre personne que le titulaire ou un gérant | Refusée, API 403 |
| 1 | Numéro déjà membre de l'agence, ou invitation déjà en attente | Refusée, API 409 |
| 1 | Plafond d'invitations du jour atteint (chaque invitation coûte un SMS) | Refusée, API 429 |
| 6 | Réservation sans option chauffeur, ou d'un propriétaire particulier | Refusée, API 409 |
| 6 | Réservation en attente, refusée, expirée, annulée, ou départ passé | Refusée, API 409 |
| 6 | La personne choisie n'est pas chauffeur de cette agence | Refusée, API 422 |
| 6 | Permis du chauffeur non vérifié | Refusée, API 422, « Le permis de ce chauffeur n'est pas vérifié » |
| 6 | Chauffeur déjà en mission sur des dates qui se chevauchent | Refusée, API 409 ; la base le garantit même pour deux affectations simultanées |
| 6 | Agence suspendue | Refusée, API 403 |
| 9 | Le chauffeur ouvre une mission qui n'est pas la sienne, ou une demande | API 404 |

## Règles métier et sécurité

| Action | Titulaire | Gérant | Chauffeur |
| --- | --- | --- | --- |
| Inviter ou retirer un chauffeur | Oui | Oui | Non |
| Inviter ou retirer un gérant | Oui | Non | Non |
| Affecter, changer ou retirer un chauffeur sur une réservation | Oui | Oui | Non |
| Voir les demandes, les réservations, les prix | Oui | Oui | Non |
| Voir ses missions | — | — | Oui, seulement les siennes |
| Quitter l'agence | Non (transférer d'abord) | Oui | Oui |

- Le rôle Chauffeur est attribué par le serveur à l'acceptation de l'invitation, jamais par le client.
- Un chauffeur ne peut pas réserver un véhicule de son agence (comme tout membre).
- Le téléphone et le nom complet du locataire ne sont montrés au chauffeur qu'après le paiement.
- SMS : seulement pour l'invitation (déjà en place pour les gérants) ; l'affectation et les changements passent par l'application et l'e-mail.

**Journal d'audit** : invitation, acceptation, retrait du chauffeur, affectation, changement et retrait d'affectation.

## Critères d'acceptation

Vérifiés à la clôture de la phase 5 (tâche 5.9). API : `backend/test/agency-drivers.e2e-spec.ts` ; écrans (affectation, missions sans montant, téléphone après le paiement) : `frontend/src/app/compte/demandes/demandes.test.tsx` et `missions/missions.test.tsx`.

- [x] Le titulaire et un gérant peuvent inviter un chauffeur ; un gérant ne peut toujours pas inviter un gérant (403).
- [x] À l'acceptation, le chauffeur a le rôle Chauffeur et ne voit ni les demandes, ni les réservations, ni les véhicules, ni l'équipe de l'agence (404 ou 403 sur l'API).
- [x] Une réservation avec chauffeur acceptée ou payée reçoit un chauffeur de l'agence au permis vérifié ; le chauffeur est prévenu.
- [x] L'affectation est refusée pour une réservation sans chauffeur, d'un particulier, inactive ou après le départ (409).
- [x] L'affectation est refusée pour une personne qui n'est pas chauffeur de l'agence ou dont le permis n'est pas vérifié (422).
- [x] Un chauffeur ne peut pas avoir deux missions qui se chevauchent, même avec deux affectations simultanées (409).
- [x] Le chauffeur voit ses missions sans aucun montant ; le téléphone du locataire n'apparaît qu'après le paiement.
- [x] Changer ou retirer le chauffeur prévient les chauffeurs concernés ; une annulation ou une expiration aussi.
- [x] Un chauffeur qui quitte l'agence ou en est retiré perd ses missions à venir ; le titulaire et les gérants sont prévenus.
- [x] Chaque action listée dans le journal d'audit crée une entrée.
- [x] Toutes les routes utilisées sont documentées dans Swagger.
