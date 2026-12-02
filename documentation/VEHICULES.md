# Véhicules et annonces

Un véhicule proposé à la location est une **annonce**. Elle appartient soit à un propriétaire particulier,
soit à une agence, jamais aux deux. Le modèle de données est décrit dans
[`MODELE_DONNEES.md`](MODELE_DONNEES.md) ; la recherche et la fiche publique dans [`RECHERCHE.md`](RECHERCHE.md).

## Qui publie

- Un **propriétaire** (rôle `OWNER`) dont la pièce d'identité est vérifiée.
- Une **agence vérifiée** : son titulaire et son gérant gèrent ses véhicules.
- Voitures et utilitaires d'abord : citadine, berline, SUV, 4×4, pick-up, minibus, utilitaire. Les motos
  viendront plus tard.

## Contenu d'une annonce

| Rubrique | Champs | Visibilité |
|---|---|---|
| Véhicule | Catégorie, marque, modèle, année, boîte, carburant, places, climatisation, couleur, description | Publique |
| Lieu | Pays, ville (choisie dans la liste), quartier (texte libre) | Publique ; l'adresse exacte est donnée à la réservation |
| Immatriculation | Plaque, en majuscules | Privée : administration, puis locataire d'une réservation confirmée |
| Tarifs | Prix par jour, réductions semaine et mois, caution, kilométrage par jour, chauffeur | Publique |

## Villes

Les villes proposées sont **paramétrables par pays** (table `cities`), pour que la recherche par ville soit
fiable : une annonce est rattachée à une ville de la liste (`cityId`), jamais à un texte libre. Liste publique,
sans session : `GET /api/v1/cities?country=BJ` (villes actives, les plus demandées d'abord).

Au lancement, pour le Bénin : Cotonou, Abomey-Calavi, Porto-Novo, Parakou, Ouidah, Bohicon, Natitingou,
Lokossa, Djougou et Kandi. Ajouter une ville ou en désactiver une ne demande aucune modification du code
(l'écran d'administration des villes viendra avec la phase 9). Une ville désactivée disparaît de la liste et
ne peut plus être choisie ; les annonces qui y sont déjà rattachées la gardent. Lors de la migration, la ville
saisie librement sur les annonces existantes a été rattachée à la liste (sans tenir compte des majuscules ni
des accents), et une ville inconnue y a été ajoutée plutôt que perdue.

## Tarifs

Tous les montants sont des **francs CFA entiers** (`XOF`), jamais des nombres à virgule.

| Élément | Règle |
|---|---|
| Prix par jour | 1 000 à 5 000 000 FCFA |
| Réduction semaine | Facultative, 0 à 90 %, à partir de 7 jours |
| Réduction mois | Facultative, 0 à 90 %, à partir de 28 jours ; sinon la réduction de la semaine s'applique |
| Caution | 0 à 50 000 000 FCFA, indiquée à part et jamais incluse dans le prix ; payée avec la location, conservée par la plateforme et rendue après l'état des lieux de retour ([`PAIEMENTS.md`](PAIEMENTS.md)) |
| Kilométrage | Illimité par défaut, ou plafond de 50 à 2 000 km par jour |
| Chauffeur | Sans chauffeur, avec chauffeur ou les deux ; supplément par jour (1 000 à 1 000 000 FCFA) obligatoire dès que le chauffeur est proposé |
| Carburant | À la charge du locataire |

Calcul (`src/vehicles/pricing.ts`) : prix de la location = durée × prix par jour ; la réduction s'applique
à ce montant seulement (pas au chauffeur) et est arrondie au franc inférieur ; le supplément chauffeur
s'ajoute (durée × supplément par jour).

Exemple : 7 jours à 25 000 FCFA avec 10 % à la semaine et un chauffeur à 10 000 FCFA par jour →
175 000 − 17 500 + 70 000 = **227 500 FCFA**, caution en plus.

## Calendrier

La location se fait **à la journée**. Les dates sont des jours du pays (heure du Bénin, UTC+1).

| Réglage de l'annonce | Par défaut | Limites |
|---|---|---|
| Durée minimale d'une location (`minRentalDays`) | 1 jour | 1 à 90 jours |
| Durée maximale (`maxRentalDays`) | 30 jours | au moins la durée minimale, 90 jours au plus |
| Préavis (`noticeDays`) : jours entre la demande et le début | 1 jour | 0 à 30 jours |

**Indisponibilités** : le propriétaire, ou le titulaire et le gérant de l'agence, bloquent des périodes (jours
entiers, bornes comprises, à partir d'aujourd'hui, 366 jours au plus), avec une note privée facultative. Deux
périodes d'un même véhicule ne peuvent pas se chevaucher : la base le garantit (contrainte d'exclusion sur
les intervalles de dates, extension PostgreSQL `btree_gist`). Les réservations acceptées (phase 5) bloqueront les dates
de la même façon.

| Route | Qui | Rôle |
|---|---|---|
| `GET /api/v1/vehicles/{id}/unavailabilities` | Gestionnaires | Périodes bloquées, y compris celles des réservations acceptées (`bookingId`) ; 90 jours à partir d'aujourd'hui par défaut, 6 mois au plus |
| `POST /api/v1/vehicles/{id}/unavailabilities` | Gestionnaires | Bloquer une période (409 si elle en chevauche une autre) |
| `DELETE /api/v1/vehicles/{id}/unavailabilities/{periodId}` | Gestionnaires | Débloquer (409 pour une période créée par une réservation acceptée : il faut annuler la réservation) |
| `GET /api/v1/vehicles/{id}/availability` | Public, annonce publiée | Dates bloquées (sans leur note), premier jour possible, durées minimale et maximale |

La règle d'une demande sur des dates (préavis, durées) est dans `src/vehicles/rental-calendar.ts` : la
recherche et les réservations l'utilisent.

## Cycle de vie

```mermaid
stateDiagram-v2
    [*] --> DRAFT : création
    DRAFT --> IN_REVIEW : envoi pour vérification
    IN_REVIEW --> PUBLISHED : documents validés
    IN_REVIEW --> DRAFT : documents refusés
    PUBLISHED --> SUSPENDED : assurance ou visite technique expirée
    SUSPENDED --> PUBLISHED : documents à jour validés
    PUBLISHED --> DRAFT : immatriculation modifiée
    DRAFT --> ARCHIVED
    PUBLISHED --> ARCHIVED
    SUSPENDED --> ARCHIVED
    ARCHIVED --> [*]
```

- Seul l'examen par l'administration publie une annonce.
- Modifier le prix, la description ou les photos ne demande pas de nouvel examen. Modifier
  l'immatriculation d'une annonce publiée ou suspendue la renvoie **en brouillon** : elle doit être renvoyée
  avec des documents à jour (la carte grise doit correspondre à la nouvelle plaque).
- Une annonce archivée ne revient jamais ; sa plaque peut alors être proposée dans une nouvelle annonce.
  Tant qu'une annonce n'est pas archivée, **une même plaque ne peut pas être proposée deux fois** (par
  pays).

## Routes de l'API

Détail dans Swagger (groupe « Véhicules »). Toutes exigent une session.

| Route | Qui | Rôle |
|---|---|---|
| `POST /api/v1/vehicles` | Propriétaire, ou titulaire / gérant de l'agence (`agencyId`) | Créer un brouillon |
| `GET /api/v1/vehicles/mine` | Propriétaire | Ses véhicules personnels |
| `GET /api/v1/agencies/{id}/vehicles` | Titulaire ou gérant | Véhicules de l'agence |
| `GET /api/v1/vehicles/{id}` | Gestionnaires de l'annonce | Annonce complète, immatriculation comprise |
| `PATCH /api/v1/vehicles/{id}` | Gestionnaires | Modifier (seuls les champs envoyés changent) |
| `POST /api/v1/vehicles/{id}/submit` | Gestionnaires | Envoyer un brouillon pour vérification |
| `POST /api/v1/vehicles/{id}/archive` | Gestionnaires | Archiver, définitivement |

Conditions pour envoyer une annonce en vérification (403 avec un `code` que le site sait reconnaître) :

| Condition | Code si elle manque |
|---|---|
| Véhicule personnel : pièce d'identité du propriétaire vérifiée | `IDENTITY_NOT_VERIFIED` |
| Véhicule d'agence : agence vérifiée | `AGENCY_NOT_VERIFIED` |
| Photos de l'avant, de l'arrière, d'un côté et de l'intérieur | `VEHICLE_INCOMPLETE` |

Un véhicule personnel ne se crée qu'avec le rôle propriétaire (403, `code: OWNER_ROLE_REQUIRED`). Un
brouillon se prépare sans vérification préalable : on peut tout saisir, puis faire vérifier son identité
avant l'envoi. Création, envoi, archivage et modification de l'immatriculation d'une annonce publiée sont
inscrits au journal d'audit.

## Photos

| Règle | Détail |
|---|---|
| Nombre | 15 au plus par annonce ; avant, arrière, un côté et l'intérieur obligatoires pour envoyer l'annonce en vérification |
| Format | JPEG, PNG ou WebP, 8 Mo au plus, type vérifié sur le contenu ; réduites dans le navigateur avant l'envoi |
| Miniature | Créée dans le navigateur à l'envoi (JPEG, 480 px, 300 Ko au plus) et envoyée avec la photo (champ `thumbnail`) ; affichée dans les listes pour économiser les données mobiles |
| Ordre | La première photo est la photo principale ; l'ordre se change en une fois (`PUT /vehicles/{id}/photos/order`) |
| Retrait | Refusé sur une annonce en vérification ou publiée s'il manquerait alors une vue obligatoire |
| Envois | 60 par heure et par compte |

**Visibilité** : les photos ne sont publiques que lorsque l'annonce est publiée. Elles sont alors servies
par `GET /api/v1/vehicle-photos/{id}`, sans session, avec un cache d'un an (chaque photo a une adresse
unique et ne change jamais) : un CDN pourra se placer devant en production. Tant que l'annonce est en
brouillon, en vérification ou suspendue, seuls ses gestionnaires la voient, par des liens temporaires de
5 minutes. Le stockage lui-même n'est jamais ouvert au public.

La miniature est servie par la même adresse avec `?taille=miniature` (même cache). Une photo envoyée sans
miniature (navigateur qui ne sait pas réduire les images, ou photo antérieure) est alors servie en grand format.

Gèrent les photos : le propriétaire particulier, ou le titulaire et le gérant de l'agence (404 pour toute
autre personne, 403 si l'agence est suspendue).

## Règles garanties par la base

Un seul propriétaire (personne ou agence), année de 1980 à 2100, 1 à 60 places, plaque en lettres
majuscules et chiffres, montants dans les limites ci-dessus, supplément chauffeur si et seulement si le
chauffeur est proposé, date de publication pour une annonce publiée ou suspendue, date de suspension si et
seulement si elle est suspendue. Si le compte qui a créé le véhicule d'une agence est supprimé, le véhicule
reste à l'agence.

## Documents du véhicule

Joints à l'envoi en vérification (`POST /api/v1/vehicles/{id}/submit`), après avoir envoyé chaque fichier par
`POST /api/v1/files` avec l'usage `VEHICLE_DOCUMENT` (photo ou PDF) :

| Document | Obligatoire | Date d'expiration |
|---|---|---|
| Carte grise (`REGISTRATION_CERTIFICATE`) | Oui | — |
| Attestation d'assurance (`INSURANCE`) | Oui | `insuranceExpiresOn` |
| Visite technique (`TECHNICAL_INSPECTION`) | Oui | `inspectionExpiresOn` |
| Procuration (`POWER_OF_ATTORNEY`) | Si la carte grise est au nom d'une autre personne | — |

- Les documents restent **privés** : seuls l'administration et la personne qui les a envoyés y ont accès.
- Ils forment un dossier de vérification de type « Véhicule », examiné dans le même espace que les pièces
  d'identité (voir [`VERIFICATION.md`](VERIFICATION.md)). L'administration y voit le véhicule et sa plaque.
- L'annonce passe en vérification et son dossier est créé **ensemble** : si l'un échoue, rien ne change.
- **Validation** : l'annonce est publiée. **Refus** : elle revient en brouillon, avec le motif ; on la corrige
  puis on la renvoie avec de nouveaux documents. Le propriétaire est prévenu dans l'application et par e-mail.
- **Archivage** d'une annonce en vérification : son dossier en attente est clos, sans notification.
- Une assurance ou une visite technique déjà expirée est refusée dès l'envoi.

## Échéances : rappel, suspension et renouvellement

Les dates en vigueur sont celles du **dernier dossier « Véhicule » validé** de l'annonce
(`GET /api/v1/vehicles/{id}/documents`). Un contrôle tourne **chaque jour à 6 h, heure du Bénin** (tâche
planifiée BullMQ `vehicle-expiries` : une seule exécution par jour, même avec plusieurs instances de l'API).

| Moment | Effet |
|---|---|
| 30 jours avant l'échéance de l'assurance ou de la visite technique | Rappel dans l'application et par e-mail, **une seule fois par document** |
| Lendemain de l'échéance | Annonce **suspendue** (plus visible, photos retirées du public), motif enregistré, propriétaire prévenu, journal d'audit |

Destinataires : le propriétaire particulier, ou le titulaire et les gérants de l'agence.

**Renouvellement** (`POST /api/v1/vehicles/{id}/documents`, annonce publiée ou suspendue) : mêmes documents et
dates que pour l'envoi en vérification. L'annonce **garde son statut pendant l'examen**.

| Décision | Annonce publiée | Annonce suspendue |
|---|---|---|
| Documents validés | Reste publiée, nouvelles dates en vigueur (« Documents mis à jour ») | Republiée (« Annonce de nouveau en ligne ») |
| Documents refusés | Reste publiée jusqu'à l'échéance actuelle (« Documents à corriger ») | Reste suspendue (« Documents à corriger ») |

- Un renouvellement en attente **n'empêche pas la suspension** à l'échéance : un véhicule non assuré ne doit pas
  être loué.
- Des documents dont la date est dépassée au moment de la décision ne peuvent pas être validés (409).
- Sur le site, la carte « Documents du véhicule » de l'annonce affiche les échéances (« à renouveler » dans les
  30 jours, « expiré » ensuite) et reçoit les documents à jour.

## Écrans du site

Écrans de gestion des annonces ; les écrans publics (accueil, recherche, fiche) sont décrits dans
[`RECHERCHE.md`](RECHERCHE.md#écrans-publics-du-site).

| Écran | Adresse | Qui |
|---|---|---|
| Mes véhicules (onglet visible avec le rôle propriétaire) | `/compte/vehicules` | Propriétaire |
| Ajouter un véhicule | `/compte/vehicules/nouveau`, ou `?agence=<id>` pour une agence | Propriétaire, titulaire ou gérant |
| Annonce : statut, photos, envoi pour vérification, calendrier et règles de location, informations, archivage | `/compte/vehicules/<id>` | Gestionnaires de l'annonce |
| Véhicules de l'agence (carte de la fiche agence) | `/compte/agences/<id>#vehicules` | Titulaire ou gérant |

- **Formulaire** : véhicule, lieu, tarifs. Les montants ne prennent que des chiffres (espaces de saisie
  acceptés) ; un **aperçu du prix** pour 1, 7 et 28 jours se met à jour pendant la saisie, avec le même
  calcul que l'API. Le supplément chauffeur n'apparaît que si le chauffeur est proposé.
- **Photos** : ajout vue par vue (la vue suivante manquante est proposée automatiquement), réduites dans le
  navigateur avant l'envoi, ordre modifiable, photo principale en tête.
- **Envoi pour vérification** (brouillon seulement) : la carte rappelle ce qui manque (identité ou agence à
  faire vérifier, vues obligatoires) avec un lien vers la bonne page ; elle reçoit les documents (photo ou
  PDF) et leurs dates d'expiration.
- Après un changement d'immatriculation sur une annonce publiée, un message explique le retour en brouillon.
- **Calendrier** (carte de l'annonce, `#calendrier`) : grille du mois (du lundi au dimanche, heure du Bénin),
  du mois en cours aux six suivants ; jours passés et bloqués non cliquables. Un clic sur un jour libre fixe le
  début, un second la fin de la période à bloquer, avec une note privée facultative ; chaque période du mois
  se débloque d'un clic. Les règles de location (durées minimale et maximale, préavis) s'y enregistrent aussi.
