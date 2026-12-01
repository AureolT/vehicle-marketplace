# Comptes Agence

Une agence de location gère son parc à plusieurs. Le parcours complet (inscription, délégation, vérification
par l'administrateur) est décrit dans le cas d'utilisation
[`cas-utilisation/CU-AG-01-inscription-agence.md`](cas-utilisation/CU-AG-01-inscription-agence.md).

Une agence reste « en attente de vérification », sans pouvoir publier de véhicule, tant qu'un administrateur
n'a pas validé la pièce d'identité du titulaire puis le dossier de l'agence (RCCM, IFU) : voir [`VERIFICATION.md`](VERIFICATION.md).

## Rôles dans une agence

| Rôle      | Code      | Obtention                                                                   |
|-----------|-----------|-----------------------------------------------------------------------------|
| Titulaire | `OWNER`   | Création de l'agence, ou transfert de titularité                            |
| Gérant    | `MANAGER` | Réponse « Oui » à « Gérerez-vous vous-même l'agence ? », ou invitation acceptée |
| Chauffeur | `DRIVER`  | Invitation du titulaire ou d'un gérant, acceptée ; ne voit que ses missions ([CU-AG-02](cas-utilisation/CU-AG-02-chauffeur.md)) |

Un membre peut **cumuler** des rôles : le créateur qui gère lui-même est titulaire **et** gérant. En base,
chaque rôle est une ligne de `agency_members` ; l'API renvoie un membre par personne avec la liste
`roles` (et `myRoles` pour l'utilisateur connecté).

### Droits

| Action                                                              | Titulaire | Gérant | Chauffeur |
|---------------------------------------------------------------------|:---------:|:------:|:---------:|
| Voir l'agence et ses membres                                        | ✓         | ✓      | ✗ (403)   |
| Modifier les informations de l'agence                               | ✓         | ✓      | ✗         |
| Véhicules et tarifs (voir [`VEHICULES.md`](VEHICULES.md)) ; calendrier, réservations, états des lieux (à venir) | ✓ | ✓ | ✗ |
| Inviter, annuler une invitation ou retirer un **chauffeur**         | ✓         | ✓      | ✗         |
| Affecter, changer ou retirer le chauffeur d'une réservation         | ✓         | ✓      | ✗         |
| Inviter, annuler une invitation ou retirer un **gérant**            | ✓         | ✗      | ✗         |
| Transférer la titularité (code SMS)                                 | ✓         | ✗      | ✗         |
| Compte de versement, versements et relevés (phase Paiements)        | ✓         | ✗      | ✗         |
| Documents de vérification, suspension ou fermeture (phase 2)        | ✓         | ✗      | ✗         |
| Voir ses missions (`GET /bookings/missions`)                        | —         | —      | ✓         |
| Quitter l'agence                                                    | ✗ (transférer d'abord) | ✓ | ✓ |

Un chauffeur qui quitte l'agence ou en est retiré perd ses missions à venir ; le titulaire et les gérants sont
prévenus pour les réaffecter. Les règles d'affectation sont dans [`RESERVATIONS.md`](RESERVATIONS.md).

Le titulaire **garde tous les droits de gestion**, même quand un gérant est en place : il voit et peut
faire tout ce que fait le gérant.

### Règles

- Une agence a toujours **exactement un titulaire** : index unique partiel en base
  (`agency_members_single_owner`), et le titulaire ne peut ni être retiré ni partir (422).
- Plusieurs gérants sont possibles.
- Créer une agence exige un **numéro vérifié** (403).
- Un utilisateur peut appartenir à plusieurs agences et en créer au plus **5**.
- Un non-membre reçoit **404** sur une agence : son existence n'est révélée qu'à ses membres.
- Une agence **suspendue** reste consultable par ses membres, mais plus modifiable (403).
- Le corps des requêtes n'accepte aucun champ de rôle : les rôles sont toujours attribués par le serveur.

## Création

`POST /agencies` avec `selfManaged` (« Gérerez-vous vous-même l'agence ? ») :

- **`true`** : le créateur reçoit les rôles Titulaire et Gérant ;
- **`false`** : le créateur reçoit le rôle Titulaire, et `managerPhone` (obligatoire, différent du sien)
  reçoit une invitation de gérant par SMS. Tant qu'aucun gérant n'a accepté, le titulaire gère seul.

## Invitations

1. Le titulaire invite une personne **par son numéro de mobile**, comme gérant.
2. La personne reçoit un SMS avec le lien de ses invitations (`/compte/agences`) ; elle se connecte ou
   s'inscrit (sans la question « Que souhaitez-vous faire ? »), puis ajoute et vérifie ce numéro.
3. Elle accepte (elle devient gérante) ou refuse ; le titulaire peut annuler l'invitation.

- Validité : **7 jours** ; une invitation expirée est ignorée et peut être renouvelée.
- Une seule invitation en attente par agence et par numéro (index unique en base).
- Inviter quelqu'un comme titulaire est impossible (contrainte en base).
- **20 invitations par jour et par agence** et **30 par jour et par utilisateur** au maximum (chaque invitation envoie un SMS).

## Transfert de titularité

1. Le titulaire demande un code : `POST /agencies/{id}/ownership/request-code` (SMS à son numéro vérifié).
2. Il choisit un **gérant de l'agence au numéro vérifié** et confirme avec le code :
   `POST /agencies/{id}/ownership` `{ newOwnerId, code }`.
3. Le gérant devient titulaire (il garde son rôle de gérant) ; l'ancien titulaire **reste gérant** et peut
   ensuite quitter l'agence.

Le changement est fait dans une transaction qui verrouille l'agence : deux opérations concurrentes ne
peuvent pas la laisser sans titulaire.

## Routes

Détail des corps et réponses : Swagger, rubrique « Agences ».

| Route                                               | Accès                               |
|-----------------------------------------------------|-------------------------------------|
| `POST /agencies`                                    | utilisateur au numéro vérifié       |
| `GET /agencies/mine`                                | tout utilisateur                    |
| `GET /agencies/{id}`, `GET /agencies/{id}/members`  | membre                              |
| `PATCH /agencies/{id}`                              | titulaire ou gérant                 |
| `DELETE /agencies/{id}/members/{userId}`            | titulaire, ou soi-même pour quitter (sauf titulaire) |
| `POST`, `GET /agencies/{id}/invitations`            | titulaire                           |
| `DELETE /agencies/{id}/invitations/{invitationId}`  | titulaire                           |
| `POST /agencies/{id}/ownership/request-code`        | titulaire                           |
| `POST /agencies/{id}/ownership`                     | titulaire                           |
| `GET /agency-invitations`                           | personne invitée, numéro vérifié    |
| `POST /agency-invitations/{id}/accept`, `…/decline` | personne invitée, numéro vérifié    |

Le téléphone de contact d'une agence peut être un **fixe** ; celui d'un compte ou d'une invitation doit
être un **mobile** (il reçoit des SMS).

## Journal d'audit

`agency.created` (avec `selfManaged` et les rôles attribués), `agency.updated`, `agency.member.invited`,
`agency.invitation.accepted`, `agency.invitation.declined`, `agency.invitation.revoked`,
`agency.member.removed`, `agency.member.left`, `agency.ownership.transferred` (ancien et nouveau titulaire).

## Reprise des données (migration `agency_owner_and_manager_roles`)

- Les membres et invitations **Gestionnaire (`STAFF`)** sont supprimés : les convertir en gérants leur
  aurait donné plus de droits sans décision de quiconque.
- Dans chaque agence existante, le créateur devient titulaire s'il est encore membre ; sinon, le plus
  ancien gérant. Les gérants existants le restent.
