# Comptes Agence

Une agence de location gère son parc à plusieurs. Tout utilisateur peut créer une agence ; il en devient
le **gérant**. Les documents de l'agence (RCCM, IFU) seront vérifiés en phase 2 : d'ici là, une agence
est « en attente de vérification » et ne pourra pas publier de véhicule.

## Rôles dans une agence

| Rôle       | Code      | Droits                                                                          |
|------------|-----------|---------------------------------------------------------------------------------|
| Gérant     | `MANAGER` | Tout : informations de l'agence, membres, invitations, (plus tard) versements    |
| Gestionnaire | `STAFF` | Véhicules et réservations (à partir des phases 3 et 5) ; consulte l'agence et ses membres |

Règles :
- une agence garde **toujours au moins un gérant** (impossible de retirer ou rétrograder le dernier, 422) ;
- pour passer la main : promouvoir un gestionnaire en gérant, puis quitter l'agence ;
- un utilisateur peut appartenir à plusieurs agences et créer au plus **5** agences ;
- un non-membre reçoit **404** sur une agence : son existence n'est révélée qu'à ses membres ;
- une agence **suspendue** reste consultable par ses membres, mais plus modifiable (403).

## Invitations

1. Le gérant invite une personne **par son numéro de mobile**, avec un rôle.
2. La personne reçoit un SMS ; elle répond une fois connectée avec ce numéro (ou après s'être inscrite).
3. Elle accepte (elle devient membre avec ce rôle) ou refuse ; le gérant peut annuler l'invitation.

- Validité : **7 jours** ; une invitation expirée est ignorée et peut être renouvelée.
- Une seule invitation en attente par agence et par numéro (index unique en base).
- **20 invitations par jour et par agence** au maximum (chaque invitation envoie un SMS).

## Routes

Détail des corps et réponses : Swagger, rubrique « Agences ».

| Route                                          | Accès               |
|------------------------------------------------|---------------------|
| `POST /agencies`                               | tout utilisateur    |
| `GET /agencies/mine`                           | tout utilisateur    |
| `GET /agencies/{id}`, `GET /agencies/{id}/members` | membre          |
| `PATCH /agencies/{id}`                         | gérant              |
| `PATCH /agencies/{id}/members/{userId}`        | gérant              |
| `DELETE /agencies/{id}/members/{userId}`       | gérant, ou soi-même pour quitter |
| `POST`, `GET /agencies/{id}/invitations`       | gérant              |
| `DELETE /agencies/{id}/invitations/{invitationId}` | gérant          |
| `GET /agency-invitations`                      | personne invitée (ses invitations) |
| `POST /agency-invitations/{id}/accept`, `…/decline` | personne invitée |

Le téléphone de contact d'une agence peut être un **fixe** ; celui d'un compte ou d'une invitation doit
être un **mobile** (il reçoit des SMS).

## Journal d'audit

`agency.created`, `agency.updated`, `agency.member.invited`, `agency.invitation.accepted`,
`agency.invitation.declined`, `agency.invitation.revoked`, `agency.member.role_changed`,
`agency.member.removed`, `agency.member.left`.
