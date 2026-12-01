# Modèle de données

Source de vérité : [`backend/prisma/schema.prisma`](../backend/prisma/schema.prisma) et les migrations
versionnées de [`backend/prisma/migrations/`](../backend/prisma/migrations/).

## Comptes et authentification (phase 1)

```mermaid
erDiagram
    users ||--o{ user_roles : "a"
    users ||--o{ sessions : "ouvre"
    users ||--o{ auth_identities : "se connecte via"
    users {
        uuid id PK
        varchar phone UK "facultatif, E.164, vérifié par SMS quand il sert"
        varchar email UK "obligatoire, en minuscules, confirmé par code avant toute session"
        text password_hash "argon2id, facultatif (compte Google)"
        varchar first_name
        varchar last_name
        char country_code "BJ par défaut"
        enum status "ACTIVE | SUSPENDED"
    }
    user_roles {
        uuid user_id PK
        enum role PK "RENTER | OWNER | ADMIN"
    }
    sessions {
        uuid id PK
        uuid user_id FK
        char token_hash UK "SHA-256 du jeton"
        timestamptz expires_at
        timestamptz revoked_at
    }
    auth_identities {
        uuid id PK
        uuid user_id FK
        enum provider "GOOGLE"
        varchar subject "identifiant chez le fournisseur"
    }
    otp_challenges {
        uuid id PK
        enum channel "SMS | EMAIL"
        varchar recipient "numéro E.164 ou e-mail"
        enum purpose "EMAIL_VERIFICATION | PHONE_VERIFICATION | PASSWORD_RESET | AGENCY_OWNERSHIP_TRANSFER"
        char code_hash "HMAC-SHA256 du code"
        smallint attempts
        timestamptz expires_at
        timestamptz consumed_at
    }
    audit_events {
        uuid id PK
        uuid actor_id
        varchar action
        varchar target_type
        varchar target_id
        jsonb metadata
    }
```

| Table            | Rôle                                                                          |
|------------------|-------------------------------------------------------------------------------|
| `users`          | Un compte par numéro de téléphone vérifié                                     |
| `user_roles`     | Rôles cumulables : un utilisateur peut être à la fois locataire et propriétaire |
| `sessions`       | Sessions de connexion révocables (déconnexion, compte suspendu)               |
| `auth_identities`| Comptes externes liés (Google), unicité fournisseur + identifiant              |
| `otp_challenges` | Codes de vérification envoyés par SMS (confirmation de l'e-mail, vérification du numéro, mot de passe oublié, transfert de titularité), par e-mail ou par SMS      |
| `audit_events`   | Journal des actions sensibles (connexion, changement de rôle, suspension…)    |

Rôles : `RENTER` (à l'inscription), `OWNER` (sur demande), `ADMIN` (commande `admin:create`).

## Agences (phase 1)

```mermaid
erDiagram
    agencies ||--o{ agency_members : "compte"
    users ||--o{ agency_members : "appartient à"
    agencies ||--o{ agency_invitations : "envoie"
    agencies {
        uuid id PK
        varchar name
        varchar phone "E.164, fixe ou mobile"
        varchar city
        char country_code
        enum status "PENDING_VERIFICATION | VERIFIED | SUSPENDED"
        uuid created_by_id
    }
    agency_members {
        uuid agency_id PK
        uuid user_id PK
        enum role PK "OWNER | MANAGER | DRIVER (une ligne par rôle)"
    }
    agency_invitations {
        uuid id PK
        uuid agency_id FK
        varchar phone "mobile invité"
        enum role "MANAGER | DRIVER (jamais OWNER)"
        timestamptz expires_at "7 jours"
        timestamptz accepted_at
        timestamptz declined_at
        timestamptz revoked_at
    }
```

- Une seule invitation **en attente** par agence et par numéro (index unique partiel).
- Une invitation a au plus une issue : acceptée, refusée ou annulée (contrainte `CHECK`).
- Un seul titulaire (`OWNER`) par agence (index unique partiel `agency_members_single_owner`) ; un membre peut cumuler les rôles titulaire et gérant.
- Une agence n'est pas supprimée avec le compte de son créateur. Règles métier : [`AGENCES.md`](AGENCES.md).

## Fichiers privés (phase 2)

```mermaid
erDiagram
    users ||--o{ stored_files : "possède"
    stored_files {
        uuid id PK
        uuid owner_id FK
        enum purpose "IDENTITY_DOCUMENT | SELFIE | DRIVER_LICENSE | AGENCY_DOCUMENT"
        varchar content_type "déduit du contenu"
        int size "8 Mo maximum"
        char sha256
        varchar storage_key UK "private/<compte>/<aléatoire>"
        timestamptz created_at
    }
```

Le contenu est dans le stockage S3 privé ; la base n'en garde que la description. Règles :
[`FICHIERS.md`](FICHIERS.md).

## Dossiers de vérification (phase 2)

```mermaid
erDiagram
    users ||--o{ verification_requests : "dépose"
    users ||--o{ verification_requests : "examine"
    agencies ||--o{ verification_requests : "concerne"
    verification_requests ||--|{ verification_documents : "contient"
    stored_files ||--o{ verification_documents : "sert de pièce"
    verification_requests {
        uuid id PK
        enum kind "IDENTITY | DRIVER_LICENSE | AGENCY"
        enum status "PENDING | APPROVED | REJECTED"
        uuid applicant_id FK
        uuid agency_id FK "dossier d'agence uniquement"
        enum document_type "carte, CIP, passeport, permis ; vide pour une agence"
        date document_expires_on
        timestamptz submitted_at
        uuid reviewed_by_id FK
        timestamptz reviewed_at
        enum rejection_reason
        varchar reviewer_note "500 caractères"
    }
    verification_documents {
        uuid request_id PK
        enum role PK "FRONT | BACK | SELFIE | RCCM | IFU"
        uuid file_id FK
    }
```

Contraintes en base : type de pièce cohérent avec le type de dossier, agence renseignée seulement pour
un dossier d'agence, date de décision si et seulement si le dossier est traité, motif si et seulement si
il est refusé (précision obligatoire pour « autre »), un seul dossier en attente par personne et par type
ou par agence. Un fichier utilisé dans un dossier ne peut pas être supprimé. Règles :
[`VERIFICATION.md`](VERIFICATION.md).

## Véhicules (phases 3 et 4)

```mermaid
erDiagram
    users ||--o{ vehicles : "possède (particulier)"
    agencies ||--o{ vehicles : "possède (agence)"
    cities ||--o{ vehicles : "situe"
    vehicles ||--o{ vehicle_unavailabilities : "bloque"
    vehicles ||--o{ vehicle_photos : "illustre"
    vehicle_photos {
        uuid id PK
        uuid vehicle_id FK
        enum view "FRONT | BACK | SIDE | INTERIOR | OTHER"
        smallint position UK "ordre par véhicule, la première est la photo principale"
        varchar storage_key UK "grand format"
        varchar thumbnail_storage_key UK "miniature 480 px, facultative"
        int size
        int thumbnail_size
    }
    vehicle_unavailabilities {
        uuid id PK
        uuid vehicle_id FK
        date starts_on
        date ends_on "compris ; jamais deux périodes qui se chevauchent"
        varchar note "privée"
        uuid created_by_id FK
    }
    cities {
        uuid id PK
        char country_code "BJ…"
        varchar name UK "par pays"
        varchar slug UK "par pays, pour les adresses du site"
        boolean active
        smallint position "ordre de présentation"
    }
    vehicles {
        uuid id PK
        uuid owner_user_id FK "particulier, ou"
        uuid agency_id FK "agence"
        uuid created_by_id FK
        enum status "DRAFT | IN_REVIEW | PUBLISHED | SUSPENDED | ARCHIVED"
        enum category
        varchar make
        varchar model
        smallint year
        varchar registration_number "privée, unique tant que l'annonce est active"
        uuid city_id FK "ville de la liste"
        varchar district "quartier, texte libre"
        char currency "XOF"
        int daily_price "FCFA entiers"
        smallint weekly_discount_percent
        smallint monthly_discount_percent
        int deposit_amount
        int daily_mileage_limit_km "vide = illimité"
        enum driver_option "WITHOUT_DRIVER | WITH_DRIVER | BOTH"
        int driver_daily_price
        smallint min_rental_days "1 par défaut"
        smallint max_rental_days "30 par défaut"
        smallint notice_days "préavis, 1 par défaut"
        timestamptz published_at
        timestamptz suspended_at
    }
```

Règles et tarifs : [`VEHICULES.md`](VEHICULES.md).

## Réservations (phase 5)

```mermaid
erDiagram
    vehicles ||--o{ bookings : "est réservé"
    users ||--o{ bookings : "loue (locataire)"
    users |o--o{ bookings : "bénéficiaire (particulier)"
    agencies |o--o{ bookings : "bénéficiaire (agence)"
    bookings ||--o{ booking_events : "historique"
    bookings |o--o| vehicle_unavailabilities : "dates bloquées"
    bookings {
        uuid id PK
        varchar reference UK "DH-XXXXXXXX, lisible"
        uuid vehicle_id FK
        uuid renter_id FK
        uuid owner_user_id FK "particulier, ou"
        uuid agency_id FK "agence"
        enum status "PENDING | DECLINED | EXPIRED | ACCEPTED | CONFIRMED | IN_PROGRESS | COMPLETED | CANCELLED"
        date starts_on
        date ends_on "compris"
        smallint days
        boolean with_driver
        varchar message "au propriétaire, 500 caractères"
        int daily_price "prix figé à la demande, FCFA entiers"
        int base_amount "durée × prix par jour"
        smallint discount_percent
        int discount_amount
        int driver_daily_price
        int driver_amount
        int total_amount "prix de la location"
        int deposit_amount "caution, à part"
        smallint commission_rate_bps "1000 = 10 %"
        uuid driver_id FK "chauffeur d'agence affecté, location avec chauffeur"
        timestamptz respond_by "24 h ou début du départ"
        timestamptz pay_by "12 h après l'accord ou début du départ"
        enum decline_reason
        enum cancelled_by "RENTER | OWNER"
        enum cancel_reason
        int renter_refund_amount "calculés à l'annulation"
        int retained_amount
        int retained_commission_amount
    }
    booking_events {
        uuid id PK
        uuid booking_id FK
        uuid actor_id FK "vide = système (expiration, refus automatique)"
        enum from_status
        enum to_status
    }
```

Garanties en base (migration `20261201120000_bookings`) :

- **Dates bloquées** : une réservation `ACCEPTED`, `CONFIRMED` ou `IN_PROGRESS` ne peut pas en chevaucher une
  autre (`bookings_no_overlap`). Elle inscrit aussi sa période dans `vehicle_unavailabilities` (`booking_id`),
  dont la contrainte d'exclusion la protège contre les indisponibilités du propriétaire ; la recherche et le
  calendrier public lisent cette table et excluent donc les dates réservées. Une demande `PENDING` ne bloque rien.
- **Un chauffeur, une mission à la fois** : un chauffeur n'est affecté qu'à une location avec chauffeur d'une
  agence (`bookings_driver_assignment_check`) et jamais à deux missions actives qui se chevauchent
  (`bookings_driver_no_overlap`).
- **Une demande active par locataire** sur un même véhicule et des dates qui se chevauchent
  (`bookings_one_request_per_renter`).
- **Prix figé cohérent** : chaque ligne doit se recalculer exactement (durée, prix de base, réduction,
  chauffeur, total) ; un seul bénéficiaire ; champs obligatoires selon le statut (accord, refus avec motif,
  expiration, annulation avec ses montants, motif obligatoire quand le propriétaire annule).
- **Conservation** : un utilisateur, un véhicule ou une agence qui a des réservations ne peut pas être supprimé.

## Règles

- **Identifiants** : UUID v7, générés par l'application (uniques et triés dans le temps).
- **Nommage** : tables et colonnes en `snake_case`, dates en `timestamptz` (UTC).
- **Aucun secret en clair** : mot de passe haché avec argon2 ; jeton de session et code SMS stockés
  sous forme d'empreinte SHA-256. Une fuite de la base ne permet ni de se connecter ni de valider un code.
- **Contraintes en base** (défense en profondeur, en plus de la validation applicative) :
  téléphone au format E.164, e-mail normalisé en minuscules, code pays sur deux lettres,
  tentatives positives, expiration postérieure à la création.
- **Suppression** : supprimer un utilisateur supprime ses rôles et ses sessions. Le journal d'audit
  est conservé (il ne référence l'acteur que par son identifiant). Les réservations sont des pièces
  financières : elles empêchent la suppression du locataire, du bénéficiaire et du véhicule.

## Migrations

```bash
pnpm --filter backend prisma:migrate        # créer et appliquer une migration (développement)
pnpm --filter backend exec prisma migrate deploy   # appliquer les migrations existantes
```

- Une migration n'est jamais modifiée après sa fusion dans `develop` : on en crée une nouvelle.
- Les tests e2e appliquent automatiquement les migrations à la base de test (`test/global-setup.ts`).
- La CI les applique avant les tests e2e.
