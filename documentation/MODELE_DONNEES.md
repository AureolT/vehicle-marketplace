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

## Paiements (phase 6)

Règles dans [`PAIEMENTS.md`](PAIEMENTS.md). Tous les montants sont des entiers en francs CFA.

```mermaid
erDiagram
    bookings ||--o{ payments : "tentatives"
    bookings ||--o{ transfers : "remboursements et versements"
    payments ||--o{ transfers : "paiement en trop"
    payout_accounts ||--o{ transfers : "versements"
    agencies ||--o{ payout_accounts : "compte en service + historique"
    users ||--o{ payout_accounts : "propriétaire particulier"
    bookings ||--o{ ledger_entries : "journal"
```

| Table | Rôle |
| --- | --- |
| `payments` | Tentative de paiement d'une réservation acceptée : moyen (Mobile Money avec réseau et numéro, ou carte), montants figés (prix, caution, frais, taux, qui paie les frais), clé d'idempotence envoyée à l'agrégateur, référence de l'agrégateur, résultat. `applied` marque le paiement qui a confirmé la réservation. |
| `transfers` | Virement sortant : remboursement du locataire (`REFUND`) ou versement au bénéficiaire (`PAYOUT`), avec sa raison, son destinataire, son montant (brut, commission, dette retenue, frais), ses essais et son état (`WAITING`, `READY`, `SENT`, `SUCCEEDED`, `ACTION_REQUIRED`). `dedupe_key` le rend unique pour sa raison. |
| `payout_accounts` | Compte Mobile Money d'un propriétaire particulier ou d'une agence. Un changement ajoute une ligne et clôt l'ancienne (`replaced_at`) ; `usable_from` porte le délai de sécurité. |
| `ledger_entries` | Journal des mouvements : paiement reçu, remboursement, versement, commission, frais de l'agrégateur, dette d'un bénéficiaire et dette rattrapée, toujours en montant positif. |
| `payment_webhook_deliveries` | Envois du webhook de l'agrégateur déjà traités (un envoi rejoué n'est traité qu'une fois). |

`bookings.paid_at` garde l'heure de la confirmation par le paiement.

Garanties en base (migration `20261203090000_payments`) :

- **Montant d'un paiement** = prix + caution, plus les frais Mobile Money seulement s'ils sont à la charge du
  locataire (`payments_amounts_check`) ; réseau et numéro E.164 obligatoires pour Mobile Money, aucun réseau
  pour la carte (`payments_method_check`).
- **Une seule tentative en cours** par réservation (`payments_one_pending_per_booking`) et **un seul paiement
  qui confirme** (`payments_one_applied_per_booking`) ; seul un paiement réussi peut confirmer.
- **Virements cohérents** : un remboursement va au locataire, sans commission ni frais à sa charge ; un
  versement va à un seul bénéficiaire ; montant = brut − commission − dette retenue − frais si le bénéficiaire
  les paie (`transfers_kind_check`, `transfers_amounts_check`). Un virement envoyé a une référence de
  l'agrégateur, et un destinataire sauf s'il attend (`transfers_sent_check`, `transfers_recipient_check`).
- **Un seul compte de versement en service** par agence ou par propriétaire
  (`payout_accounts_one_active_per_agency`, `payout_accounts_one_active_per_owner`).
- **Conservation** : un paiement, un virement ou une ligne du journal empêche la suppression de la
  réservation, du locataire, du bénéficiaire et du compte de versement.

## Contrats et états des lieux (phase 7)

Règles dans [`ETATS_DES_LIEUX.md`](ETATS_DES_LIEUX.md).

```mermaid
erDiagram
    bookings ||--o| contracts : "contrat figé"
    bookings ||--o{ inspections : "départ, retour"
    inspections ||--o{ inspection_files : "photos, justificatif"
    inspections ||--o{ inspection_damages : "dégâts"
    inspection_damages ||--o{ inspection_files : "photo du dégât"
    inspections ||--o{ inspection_remarks : "historique"
```

| Table | Rôle |
| --- | --- |
| `contracts` | Contrat d'une réservation confirmée : version du modèle, contenu figé (JSON), empreinte SHA-256, dates des deux acceptations. Jamais modifié. |
| `inspections` | État des lieux de départ (`DEPARTURE`) ou de retour (`RETURN`) : statut (`DRAFT`, `SUBMITTED`, `SIGNED`, `CONTESTED`), version envoyée, relevés (kilométrage, carburant, propreté, équipements), caution copiée de la réservation, retenue demandée (montant, motif, explication), délai de réponse, réponse du locataire (date, moyen : application, code SMS ou acceptation tacite, commentaire). |
| `inspection_files` | Photos (8 vues obligatoires, photos en plus, photos de dégâts) et justificatif d'une retenue, dans l'espace privé (`inspections/<réservation>/…`), avec type réel, taille et empreinte ; `created_at` est l'heure de réception par le serveur. |
| `inspection_damages` | Dégâts constatés : zone, description, et leur photo. |
| `inspection_remarks` | Différences signalées par le locataire et réouvertures par le loueur, avec la version concernée. |

Sur `bookings` : `daily_mileage_limit_km` (kilométrage inclus par jour, figé à la demande comme le prix),
`started_at` (état des lieux de départ signé) et `completed_at` (location terminée).

Garanties en base (migration `20261203120000_inspections`) :

- **Un contrat** et **un état des lieux de chaque sorte** par réservation ; empreinte en hexadécimal et
  contenu objet (`contracts_sha256_check`, `contracts_content_check`).
- **Retenue bornée** : entre 0 et la caution, avec motif et explication dès qu'elle n'est pas nulle
  (`inspections_amounts_check`) ; retenue, contestation et acceptation tacite réservées au retour
  (`inspections_departure_check`).
- **Statuts cohérents** : un état des lieux envoyé a sa version, son heure d'envoi et ses relevés
  (`inspections_submitted_check`) ; un retour envoyé a son délai de réponse
  (`inspections_respond_by_check`) ; signé ou contesté implique une réponse datée
  (`inspections_answered_check`) ; une contestation vient du compte du locataire, avec son explication
  (`inspections_contested_check`).
- **Fichiers** : une seule photo par vue obligatoire et un seul justificatif par état des lieux
  (`inspection_files_one_per_view`) ; images seulement, sauf le justificatif qui peut être un PDF
  (`inspection_files_type_check`) ; une photo de dégât est rattachée à son dégât et disparaît avec lui.
- **Location datée** : en cours ou terminée implique `started_at`, terminée implique `completed_at`
  (`bookings_started_check`, `bookings_completed_check`).
- **Retenue versée sans commission** : un versement `DEPOSIT_RETENTION` n'a jamais de commission
  (`transfers_kind_check`).

## Avis et e-mails (phase 8)

Règles dans [`AVIS.md`](AVIS.md).

```mermaid
erDiagram
    bookings ||--o{ reviews : "un par côté"
    users ||--o{ reviews : "auteur"
    reviews ||--o{ review_reports : "signalements"
    users ||--o{ review_reports : "signale"
    users ||--o{ email_opt_outs : "familles coupées"
    bookings ||--o{ booking_reminders : "rappels envoyés"
```

| Table | Rôle |
| --- | --- |
| `reviews` | Avis d'une réservation : côté de l'auteur (`RENTER` pour le locataire, `OWNER` pour le loueur), auteur, note générale et trois notes (véhicule, ponctualité, communication), commentaire, date de publication. La personne notée se déduit de la réservation (locataire, propriétaire ou agence, véhicule). `hidden_at` et `moderated_comment` servent à la modération (phase 9). |
| `review_reports` | Signalements d'un avis : compte, motif (`ABUSIVE`, `PERSONAL_DATA`, `OFF_TOPIC`, `FAKE`), précision, date de traitement. |
| `email_opt_outs` | Familles d'e-mails coupées par un compte (`REMINDERS`, `REVIEWS`) ; sans ligne, la famille est envoyée. |
| `booking_reminders` | Rappels déjà envoyés pour une réservation (`RESPONSE`, `PAYMENT`, `DEPARTURE`, `RETURN`, `REVIEW_RENTER`, `REVIEW_OWNER`) : un seul par échéance. |

Garanties en base (migration `20261203180000_reviews`) :

- **Un avis par côté et par réservation**, et seulement sur une réservation terminée après un départ signé
  (déclencheur `reviews_booking_completed`).
- **Notes de 1 à 5** (`reviews_ratings_check`) ; commentaire absent ou non vide (`reviews_comment_check`).
- **Modération sur un avis publié seulement** (`reviews_moderation_check`).
- **Un signalement par compte et par avis**, effacé avec l'avis ; précision absente ou non vide.
- **Un rappel par réservation et par échéance**, une ligne par famille coupée et par compte (clés primaires).
- L'auteur d'un avis peut disparaître (compte supprimé) sans effacer l'avis.

## Litiges et administration (phase 9)

Règles dans [`ADMINISTRATION.md`](ADMINISTRATION.md).

```mermaid
erDiagram
    bookings ||--o{ disputes : "un ouvert à la fois"
    users ||--o{ disputes : "ouvre, tranche"
    disputes ||--o{ dispute_messages : "fil"
    users ||--o{ dispute_messages : "écrit"
    dispute_messages ||--o{ dispute_files : "pièces"
```

| Table | Rôle |
| --- | --- |
| `disputes` | Litige d'une réservation : référence `LIT-XXXXXX`, côté qui l'a ouvert (`RENTER`, `OWNER`) et compte, ouverture automatique (retenue contestée), motif (`DEPOSIT`, `VEHICLE_PROBLEM`, `RENTER_NO_SHOW`, `LATE_RETURN`, `OTHER`), statut (`OPEN`, `IN_REVIEW`, `RESOLVED`, `WITHDRAWN`), description, montant contesté, échéances de réponse et de décision. La décision y est enregistrée : opératrice, explication, part de la caution au loueur et au locataire, remboursement sur le prix et son partage (commission rendue, versement réduit, dette du loueur), versement au loueur (locataire absent). |
| `dispute_messages` | Messages du fil : auteur et son rôle (`RENTER`, `OWNER`, `OPERATOR`), texte (2 000 caractères). |
| `dispute_files` | Photos et PDF joints à un message, en stockage privé (type, taille, empreinte SHA-256, clé). |

Colonnes ajoutées :

- `users.suspended_at` et `users.suspension_reason` : suspension par l'opératrice, avec son motif.
- `vehicles.suspended_by_operator` (tâche 9.3) : annonce suspendue par l'opératrice, avec un motif ; seule elle la rétablit (des documents à jour ne la republient pas). Contrainte : l'annonce est alors suspendue, avec un motif non vide.
- Index `audit_events (target_type, target_id, created_at)` (tâche 9.3) : journal d'audit filtré par référence.
- `payments.received_amount` et `payments.received_currency` : ce que l'agrégateur dit avoir reçu ;
  statut `SET_ASIDE` pour un paiement au montant ou à la devise inattendus.
- Raisons de virement `DISPUTE_REFUND`, `DISPUTE_PAYOUT` et `SET_ASIDE_REFUND` ; mouvement
  `COMMISSION_REFUND` ; motif d'annulation `RENTER_NO_SHOW`.

Garanties en base (migration `20261203210000_disputes`) :

- **Un seul litige ouvert** (en attente de réponse ou en analyse) par réservation (index unique partiel
  `disputes_one_open_per_booking`).
- **Statut cohérent** (`disputes_status_check`) : un litige tranché porte sa date, son explication et tous
  ses montants ; un litige retiré n'a ni décision ni montant ; un litige ouvert n'a ni l'un ni l'autre.
- **Remboursement partagé** (`disputes_refund_split_check`) : commission rendue, versement réduit et dette
  du loueur font ensemble le remboursement décidé. Pour un locataire absent, rien n'a encore été versé : le
  remboursement vient du prix conservé, et ce seul cas verse le reste au loueur. Montants positifs ou nuls.
- **Qui ouvre quoi** (`disputes_opener_check`) : un litige automatique est un désaccord sur la caution
  ouvert par le locataire ; seul le loueur signale un locataire absent.
- Référence au format `LIT-` et six caractères ; description, explication et messages non vides ; pièces
  de taille positive, effacées avec leur message.
- **Paiement mis de côté** (`payments_set_aside_check`) : il garde le montant et la devise reçus et ne
  confirme jamais la réservation.
- Motif de suspension absent ou non vide.

## Données personnelles (phase 10)

Règles dans [`DONNEES_PERSONNELLES.md`](DONNEES_PERSONNELLES.md).

| Table | Rôle |
| --- | --- |
| `data_exports` | Copie des données d'un compte : statut (`PENDING`, `READY`, `FAILED`, `EXPIRED`), opératrice qui l'a demandée (sinon le compte), clé de l'archive dans le stockage, taille, dates de préparation, d'expiration (7 jours) et de premier téléchargement. |

Colonnes et valeurs ajoutées (migration `20261204120000_personal_data`) :

- Statut de compte `DELETED` ; `users.deletion_requested_at` (suppression demandée) et `users.erased_at`
  (données personnelles effacées, 30 jours plus tard). Index `(status, deletion_requested_at)` pour la purge.
- Objet de code `ACCOUNT_DELETION` ; notifications `DATA_EXPORT_READY`, `ACCOUNT_DELETION_REQUESTED`,
  `ACCOUNT_DELETION_CANCELLED`.
- **Une seule copie en préparation par compte** (index unique partiel `data_exports_one_pending_per_user`).
- Numéros des paiements, virements et comptes de versement : en plus de l'E.164, le format masqué d'un
  compte effacé (`+229••••••••42`).

Bêta fermée (migration `20261204150000_closed_beta`, règles dans [`BETA.md`](BETA.md)) :

| Table | Rôle |
| --- | --- |
| `invitation_codes` | Code d'invitation : libellé, **empreinte HMAC** du code (unique, le code n'est pas gardé), 4 derniers caractères pour le reconnaître, utilisations permises et consommées, expiration, désactivation, opératrice qui l'a créé. |

- `users.invitation_code_id` : code qui a permis de créer le compte (vide hors bêta ou par une invitation
  d'agence). Supprimer un code ne supprime pas les comptes (`SET NULL`).
- `invitation_codes_uses_check` : de 1 à 1 000 utilisations, et jamais plus d'utilisations consommées que
  permises ; `invitation_codes_label_check` : libellé non vide.

## Règles

- **Identifiants** : UUID v7, générés par l'application (uniques et triés dans le temps).
- **Nommage** : tables et colonnes en `snake_case`, dates en `timestamptz` (UTC).
- **Aucun secret en clair** : mot de passe haché avec argon2 ; jeton de session et code SMS stockés
  sous forme d'empreinte SHA-256. Une fuite de la base ne permet ni de se connecter ni de valider un code.
- **Contraintes en base** (défense en profondeur, en plus de la validation applicative) :
  téléphone au format E.164, e-mail normalisé en minuscules, code pays sur deux lettres,
  tentatives positives, expiration postérieure à la création.
- **Suppression** : un compte n'est jamais supprimé de la base. Sa suppression le passe `DELETED`, puis
  ses données personnelles sont effacées et le reste anonymisé
  ([`DONNEES_PERSONNELLES.md`](DONNEES_PERSONNELLES.md)). Les réservations sont des pièces financières :
  la base empêche de supprimer le locataire, le bénéficiaire ou le véhicule qu'elles citent.

## Migrations

```bash
pnpm --filter backend prisma:migrate        # créer et appliquer une migration (développement)
pnpm --filter backend exec prisma migrate deploy   # appliquer les migrations existantes
```

- Une migration n'est jamais modifiée après sa fusion dans `develop` : on en crée une nouvelle.
- Les tests e2e appliquent automatiquement les migrations à la base de test (`test/global-setup.ts`).
- La CI les applique avant les tests e2e.
