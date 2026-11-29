# Vérification des identités et des agences (KYC)

La vérification est l'avantage principal de Dohoun : chaque locataire, propriétaire et agence est contrôlé
par un administrateur à partir de pièces justificatives. Les fichiers eux-mêmes sont décrits dans
[`FICHIERS.md`](FICHIERS.md) ; le modèle de données dans [`MODELE_DONNEES.md`](MODELE_DONNEES.md).

## Dossiers

| Dossier | Pièces acceptées | Fichiers attendus |
|---|---|---|
| Identité | Carte d'identité, CIP | Recto, verso, selfie |
| Identité | Passeport | Page photo, selfie |
| Permis | Permis béninois | Recto, verso |
| Permis | Permis international | Recto (verso facultatif) |
| Agence | RCCM et IFU | Un fichier pour chacun |
| Véhicule | Carte grise, assurance, visite technique, procuration éventuelle | Un fichier pour chacun ; dates d'expiration de l'assurance et de la visite technique (voir [`VEHICULES.md`](VEHICULES.md)) |

Chaque fichier doit appartenir au demandeur et avoir été envoyé pour l'usage correspondant (une photo
envoyée comme selfie ne peut pas servir de recto). Une pièce dont la date d'expiration est passée est
refusée dès l'envoi.

Quand exiger quoi (décisions de la phase 2) : identité et permis à la première réservation ; identité avant
de publier un véhicule ; pour une agence, dossier d'agence validé et identité du titulaire vérifiée avant
la publication.

## Cycle de vie

```mermaid
stateDiagram-v2
    [*] --> PENDING : dossier envoyé
    PENDING --> APPROVED : validé par un administrateur
    PENDING --> REJECTED : refusé avec un motif
    REJECTED --> [*] : nouveau dossier possible
    APPROVED --> [*] : pièce expirée → nouveau dossier
```

- **Un seul dossier en attente** par personne et par type (identité, permis), ou par agence.
- **Décision unique** : un dossier traité ne change plus. Deux administrateurs qui décident en même temps
  ne peuvent pas aboutir tous les deux.
- **Personne n'examine son propre dossier**, même un administrateur.
- **Refus motivé** : illisible, pièce expirée, selfie qui ne correspond pas, dossier incomplet, pièce non
  acceptée, ou autre (précision obligatoire). Le message libre (500 caractères) est montré à la personne.
- **Historique** : un dossier refusé reste enregistré ; la personne en dépose un nouveau.
- **Agence** : la validation de son dossier fait passer l'agence de « en attente de vérification » à
  « vérifiée ».
- Chaque envoi et chaque décision est inscrit au journal d'audit (`verification.submitted`,
  `verification.approved`, `verification.rejected`).

## Statut d'une personne

Le statut n'est pas recopié ailleurs : il est déduit des dossiers à chaque lecture, pour le type demandé.

| Statut | Signification |
|---|---|
| `VERIFIED` | Un dossier validé dont la pièce n'est pas expirée |
| `PENDING` | Un dossier en attente d'examen |
| `REJECTED` | Le dernier dossier a été refusé (motif affiché) |
| `EXPIRED` | La pièce validée a expiré : un nouveau dossier est nécessaire |
| `NONE` | Aucun dossier |

## Routes de l'API (personne)

Détail dans Swagger (`/api/docs`, groupe « Vérification »). Toutes exigent une session.

| Route | Rôle |
|---|---|
| `GET /api/v1/verification/me` | Statut de l'identité et du permis du compte connecté |
| `POST /api/v1/verification/identity` | Déposer un dossier d'identité |
| `POST /api/v1/verification/driver-license` | Déposer un dossier de permis |
| `GET /api/v1/verification/requests/{id}` | Détail d'un de ses dossiers (décision, motif) |

Parcours : envoyer chaque fichier avec `POST /api/v1/files` (usage `IDENTITY_DOCUMENT`, `SELFIE` ou
`DRIVER_LICENSE`), puis déposer le dossier avec les identifiants reçus et la date d'expiration de la pièce,
obligatoire pour une personne (format `AAAA-MM-JJ`). L'administrateur qui a décidé n'est jamais montré à la
personne.

## Routes de l'API (agence)

| Route | Rôle d'agence requis | Rôle |
|---|---|---|
| `GET /api/v1/agencies/{id}/verification` | titulaire ou gérant | Statut de l'agence, de la pièce d'identité du titulaire et du dernier dossier |
| `POST /api/v1/agencies/{id}/verification` | titulaire | Déposer le RCCM et l'IFU (fichiers envoyés avec l'usage `AGENCY_DOCUMENT`) |

Ordre imposé :

1. Le titulaire dépose sa propre pièce d'identité (`POST /verification/identity`). Sans elle, le dépôt du
   dossier d'agence est refusé (403, `code: IDENTITY_NOT_VERIFIED`).
2. Il dépose le RCCM et l'IFU. Une agence suspendue ne peut pas déposer de dossier.
3. L'administrateur valide d'abord la pièce d'identité du titulaire, puis le dossier de l'agence : la
   validation du dossier est refusée tant que l'identité du titulaire actuel n'est pas vérifiée (409). L'agence
   passe alors à « vérifiée ».

## Examen par l'administration

Routes réservées au rôle `ADMIN` (groupe « Administration » dans Swagger) :

| Route | Rôle |
|---|---|
| `GET /api/v1/admin/verifications` | File des dossiers : en attente par défaut, du plus ancien au plus récent ; filtres `status` et `kind`, pagination par curseur |
| `GET /api/v1/admin/verifications/{id}` | Dossier complet : demandeur, agence, pièces avec un lien de lecture valable 5 minutes, identité du titulaire pour une agence |
| `POST /api/v1/admin/verifications/{id}/approve` | Valider |
| `POST /api/v1/admin/verifications/{id}/reject` | Refuser avec un motif (et une précision, obligatoire pour `OTHER`) |

- **Chaque ouverture d'un dossier est tracée** (`verification.viewed`) : les pièces sont des données
  personnelles, on sait qui les a consultées et quand.
- Ce que l'administrateur contrôle : pièce lisible et acceptée, date d'expiration conforme à la pièce, nom
  identique au compte, selfie correspondant à la photo de la pièce ; pour une agence, RCCM et IFU au nom de
  l'agence.
- Un administrateur n'examine jamais son propre dossier.

Sur le site, l'onglet **Vérifications** de l'espace compte n'apparaît qu'aux administrateurs
(`/compte/administration/verifications`) : file des dossiers par statut et par type, examen des pièces,
liste des points à contrôler, validation ou refus motivé. Un compte administrateur se crée avec
`pnpm --filter backend admin:create`.

## Écrans du site (personne et agence)

- **Mon compte** affiche l'état de la pièce d'identité et du permis, avec un lien vers
  `/compte/verification`.
- **Vérification de mon identité** (`/compte/verification`) : une carte par pièce, avec son statut, le
  motif d'un refus et, quand c'est utile (aucune pièce, refus, expiration), le formulaire d'envoi. Les photos
  demandées suivent le type de pièce choisi ; le selfie ouvre directement la caméra frontale sur téléphone.
- **Agence** : la fiche de l'agence montre l'état de sa vérification aux membres. Le titulaire y envoie le
  RCCM et l'IFU (photo ou PDF), après avoir envoyé sa propre pièce d'identité.
- Chaque fichier est envoyé dès qu'il est choisi : l'aperçu s'affiche et l'envoi du dossier n'attend plus
  que la date d'expiration.

## Décision communiquée à la personne

Chaque validation ou refus crée une notification dans l'application et un e-mail, avec le motif et le
message de l'administrateur en cas de refus, et un lien vers la page concernée. Détail :
[`NOTIFICATIONS.md`](NOTIFICATIONS.md).
