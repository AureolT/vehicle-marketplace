# Réservations et avis

Règles métier validées le 30 novembre 2026, à appliquer en phase 5 (réservations) et en phase 8 (avis).
Côté API : demande (tâche 5.2), réponse du propriétaire ou de l'agence (tâche 5.3), expirations
automatiques (tâche 5.4), annulation (tâche 5.5) et chauffeurs d'agence (tâche 5.6). Écrans du locataire : tâche 5.7 ;
écrans du propriétaire, de l'agence et du chauffeur : tâche 5.8.
Les montants, la caution et l'annulation sont décrits dans [`PAIEMENTS.md`](PAIEMENTS.md).

## Déroulé d'une réservation

```mermaid
flowchart LR
    A[Demande du locataire] --> B{Réponse sous 24 h ?}
    B -- refus ou pas de réponse --> X[Demande refusée ou expirée<br/>aucun paiement]
    B -- accord --> C{Paiement sous 12 h ?}
    C -- non --> Y[Réservation expirée<br/>dates libérées]
    C -- oui --> D[Réservation confirmée<br/>contrat signé]
    D --> E[État des lieux de départ<br/>signé par les deux parties]
    E --> F[Location en cours]
    F --> G[État des lieux de retour]
    G --> H[Caution restituée<br/>avis croisés]
```

1. **Demande** : le locataire choisit ses dates (règles de durée et de préavis de l'annonce, voir
   [`VEHICULES.md`](VEHICULES.md)) et envoie sa demande. Il ne paie rien à ce stade.
2. **Réponse du propriétaire ou de l'agence sous 24 h.** Sans réponse dans ce délai, la demande expire
   automatiquement et le locataire est prévenu.
3. **Paiement sous 12 h après l'accord** : prix de la location et caution. Sans paiement, la réservation
   expire et les dates sont libérées.
4. **Confirmation** : le contrat, accepté par le loueur à l'acceptation et par le locataire au paiement, est
   figé ; l'e-mail de confirmation contient son lien ([CU-CON-01](cas-utilisation/CU-CON-01-contrat.md)).

Parcours détaillés, erreurs et critères d'acceptation :
[CU-RES-01 Demande](cas-utilisation/CU-RES-01-demande-reservation.md),
[CU-RES-02 Réponse](cas-utilisation/CU-RES-02-reponse-demande.md),
[CU-RES-03 Annulation et expiration](cas-utilisation/CU-RES-03-annulation-expiration.md).

## Statuts

| Statut | Signification | Dates bloquées |
| --- | --- | --- |
| `PENDING` | Demande envoyée, en attente de réponse | Non |
| `DECLINED` | Refusée par le propriétaire ou l'agence (motif obligatoire) | Non |
| `EXPIRED` | Pas de réponse sous 24 h, ou pas de paiement sous 12 h après l'accord | Non |
| `ACCEPTED` | Acceptée, en attente de paiement | Oui |
| `CONFIRMED` | Payée (phase 6) | Oui |
| `IN_PROGRESS` | État des lieux de départ signé par les deux parties ([CU-EDL-01](cas-utilisation/CU-EDL-01-etat-des-lieux-depart.md)) | Oui |
| `COMPLETED` | État des lieux de retour accepté, contesté ou clos d'office ([CU-EDL-02](cas-utilisation/CU-EDL-02-etat-des-lieux-retour.md)) | Non |
| `CANCELLED` | Annulée, avec son auteur (locataire ou propriétaire) | Non |

Décisions du 30 novembre 2026 pour la phase 5 :

- **Les dates sont bloquées à l'acceptation**, pas à la demande : plusieurs locataires peuvent demander les
  mêmes jours, et accepter une demande refuse automatiquement les demandes en attente qui la chevauchent. La
  base l'interdit comme pour les indisponibilités (contrainte d'exclusion, `btree_gist`).
- **La phase 5 s'arrête au statut `ACCEPTED`** : le passage à `CONFIRMED` est branché en phase 6, derrière une
  interface de paiement avec un fournisseur de développement.
- **Le prix est figé à la demande** (détail du calcul, caution et taux de commission en francs CFA entiers).
- **Moment du départ** : début du premier jour de location, 00 h 00 heure du Bénin. Il sert à la limite des
  48 h et aux délais de réponse et de paiement, qui ne le dépassent jamais.
- **Annulation par le propriétaire ou l'agence** : remboursement total du locataire, motif obligatoire, aucune
  pénalité ; tracée pour le suivi par l'administration (phase 9).
- **Rôle Chauffeur (`DRIVER`)** créé avec ce module : il ne voit que ses missions, jamais les demandes.

## API (détail des réponses et des erreurs dans Swagger, groupe « Réservations »)

| Route | Qui | Rôle |
| --- | --- | --- |
| `GET /api/v1/listings/{id}?startsOn=…&endsOn=…` | Public | Prix des dates et `available` (dates libres ou non) : c'est le devis affiché avant la demande |
| `GET /api/v1/bookings/eligibility?withDriver=…` | Connecté | Ce qui manque pour réserver : numéro, identité, permis (sauf avec chauffeur) |
| `POST /api/v1/bookings` | Connecté | Envoyer une demande |
| `GET /api/v1/bookings/mine` | Connecté | Mes réservations de locataire, pagination par curseur |
| `GET /api/v1/bookings/mine/{id}` | Locataire de la réservation | Détail (404 pour toute autre personne) |
| `GET /api/v1/bookings/received?status=…&agencyId=…` | Propriétaire, titulaire ou gérant | Demandes reçues ; en attente : la plus proche de son échéance d'abord ; 20 par page |
| `GET /api/v1/bookings/received/{id}` | Propriétaire, titulaire ou gérant | Locataire (vérifications, ancienneté, locations terminées), prix, commission, montant versé au départ |
| `POST /api/v1/bookings/received/{id}/accept` | Propriétaire, titulaire ou gérant | Accepter |
| `POST /api/v1/bookings/received/{id}/decline` | Propriétaire, titulaire ou gérant | Refuser avec un motif |
| `GET /api/v1/bookings/mine/{id}/cancellation` | Locataire de la réservation | Ce que donnerait une annulation maintenant |
| `POST /api/v1/bookings/mine/{id}/cancel` | Locataire de la réservation | Retirer une demande ou annuler, raison facultative |
| `POST /api/v1/bookings/received/{id}/cancel` | Propriétaire, titulaire ou gérant | Annuler une réservation acceptée ou payée, motif obligatoire |

Envoi d'une demande (`POST /bookings`) :

- le corps contient l'annonce, les dates, l'option chauffeur, le message facultatif et `expectedTotalAmount`,
  le prix affiché au locataire. Ce montant sert seulement à détecter un changement de prix (409
  `BOOKING_PRICE_CHANGED`) ; le prix enregistré est toujours recalculé par le serveur, et tout autre montant
  envoyé est ignoré ;
- conditions manquantes : 403 `BOOKING_REQUIREMENTS_MISSING`, avec la liste dans `message` ;
- dates déjà bloquées : 409 `BOOKING_DATES_UNAVAILABLE` ; demande déjà envoyée par ce locataire pour ce
  véhicule sur des dates qui se chevauchent : 409 `BOOKING_ALREADY_REQUESTED` ;
- 5 demandes en attente au plus par locataire (429). Le compte est verrouillé le temps de l'enregistrement, pour
  que deux envois simultanés ne dépassent pas la limite ;
- référence lisible `DH-` suivie de 8 caractères (chiffres et lettres sans I, L, O, U) ;
- commission : taux du moment (`BOOKING_COMMISSION_RATE_BPS`, 1000 = 10 % par défaut) enregistré avec la
  demande ;
- avec un préavis de 0 jour, une location ne peut pas commencer le jour même : le départ (minuit) est déjà
  passé (422).

Réponse du propriétaire ou de l'agence :

- toute autre personne, y compris un chauffeur, reçoit 404 ; une agence suspendue ne peut plus répondre (403)
  mais voit ses demandes ;
- **accepter** se fait en une transaction, verrouillée sur le véhicule : les réponses simultanées passent l'une
  après l'autre. La demande devient `ACCEPTED`, ses dates sont inscrites dans le calendrier du véhicule
  (`vehicle_unavailabilities.booking_id`), le délai de paiement est fixé (12 h, jamais au-delà du départ) et les
  autres demandes en attente qui chevauchent ces dates sont refusées avec le motif « Véhicule indisponible »
  (refus du système, sans auteur). Une annonce qui n'est plus en ligne ne peut pas accepter (409) ;
- **refuser** exige un motif (`VEHICLE_UNAVAILABLE`, `RENTER_PROFILE`, `OTHER`) et accepte un commentaire de
  300 caractères, jamais montré au locataire pour `RENTER_PROFILE` ;
- une demande expirée, retirée ou déjà traitée renvoie 409 avec le motif ;
- la commission est arrondie au franc inférieur : 157 500 FCFA → 15 750 FCFA de commission, 141 750 FCFA versés
  au départ ;
- une période créée par une réservation ne peut pas être débloquée depuis le calendrier (409) : il faut annuler
  la réservation.

## Expirations automatiques

| Échéance | Avant | Après | Effets |
| --- | --- | --- | --- |
| Délai de réponse (`respondBy`) dépassé | `PENDING` | `EXPIRED` | Locataire et loueur prévenus (« Demande expirée ») |
| Délai de paiement (`payBy`) dépassé | `ACCEPTED` | `EXPIRED` | Dates libérées (période retirée du calendrier), locataire et loueur prévenus (« Réservation expirée ») |

- File BullMQ `booking-expirations` : chaque échéance est programmée à l'heure exacte, à l'envoi de la demande
  puis à l'acceptation (identifiant de tâche par réservation et par échéance). Une file indisponible ne fait
  échouer ni la demande ni l'accord.
- Un **balayage toutes les 15 minutes** rattrape les échéances manquées (redémarrage, Redis vidé).
- **Idempotent** : l'expiration ne s'applique que si la réservation est toujours dans l'état attendu et que
  l'échéance est passée ; une échéance reçue plusieurs fois ne produit qu'un changement, une entrée
  d'historique, une notification par personne et une entrée d'audit (`booking.expired`, sans auteur, avec
  l'étape `response` ou `payment`).
- Avant d'enregistrer une nouvelle demande, les demandes périmées du locataire sont expirées : elles ne
  comptent plus dans sa limite de 5 ni dans la règle « une demande par véhicule et par dates ».
- En phase 6, un paiement ne peut être lancé qu'avant `payBy` ; lancé avant, il a 15 minutes pour aboutir
  (l'expiration attend son résultat). Le passage à `CONFIRMED` est un changement d'état conditionnel comme
  l'expiration : les deux ne peuvent pas aboutir, et un paiement arrivé trop tard est remboursé
  ([CU-PAI-01](cas-utilisation/CU-PAI-01-paiement-reservation.md)).

## Annulation

| Qui | Statuts | Montants enregistrés |
| --- | --- | --- |
| Locataire | `PENDING` (retrait), `ACCEPTED`, `CONFIRMED` | Rien avant le paiement ; une fois payée : tout est rendu jusqu'à 48 h avant le départ, ensuite 50 % du prix retenus (au franc inférieur, en faveur du locataire), caution toujours rendue |
| Propriétaire, titulaire ou gérant | `ACCEPTED`, `CONFIRMED` (une demande en attente se refuse) | Remboursement total ; motif obligatoire ; aucune pénalité, annulation tracée |

- **Avant le départ seulement** (minuit, heure du Bénin, le premier jour) ; ensuite 409 : un problème relève d'un
  litige (phase 9). Une réservation refusée, expirée, déjà annulée, en cours ou terminée renvoie 409.
- `GET /bookings/mine/{id}/cancellation` montre au locataire ce que donnerait l'annulation maintenant (montants,
  date limite sans frais, raison si elle est impossible).
- La réservation est verrouillée le temps de l'annulation : un double envoi ne produit qu'une annulation. Un accord
  et un retrait simultanés finissent toujours en réservation annulée, dates libres.
- Les montants (`renter_refund_amount`, `retained_amount`, `retained_commission_amount`) sont calculés et
  enregistrés à l'annulation ; le remboursement et le versement de la part retenue sont exécutés par le module
  Paiements (phase 6), une seule fois par réservation.
- Les dates sont libérées ; l'autre partie est prévenue (et les autres gérants quand l'agence annule), le
  locataire reçoit une confirmation avec le montant remboursé. Le commentaire reste interne.
- Journal d'audit `booking.cancelled` : auteur, statut d'origine, motif, montants.

## Écrans du locataire (tâche 5.7)

| Écran | Adresse | Contenu |
| --- | --- | --- |
| Fiche publique | `/vehicules/<id>?debut=…&fin=…` | « Demander à réserver » actif une fois le prix des dates calculé et les dates libres |
| Récapitulatif | `/compte/reserver/<id>?debut=…&fin=…[&chauffeur=avec]` | Véhicule, dates, conditions à remplir (numéro vérifié sur place, liens vers la vérification de l'identité et du permis), message au propriétaire, prix et caution, « Envoyer la demande » |
| Mes réservations | `/compte/reservations` | Liste avec statut et prochaine échéance (« Réponse attendue dans 19 h », « À payer dans 5 h ») |
| Détail | `/compte/reservations/<id>` | Confirmation d'envoi, étapes (réponse, paiement, contrat), motif d'un refus, remboursement d'une annulation, prix |
| Annulation | `/compte/reservations/<id>/annuler` | Politique, montants rendus ou retenus (aperçu de l'API), raison facultative |

- **Retour après inscription** : un visiteur non connecté qui ouvre le récapitulatif arrive sur l'inscription
  (`/inscription?suite=…`), sans la question « Que souhaitez-vous faire ? », puis revient au récapitulatif avec
  l'adresse complète : véhicule, dates et option chauffeur. Le message en cours de saisie est gardé dans le
  navigateur (`sessionStorage`) jusqu'à l'envoi.
- **Vérifications** : le lien vers `/compte/verification?suite=…` affiche « Revenir à ma réservation » ; une pièce
  en cours d'examen bloque l'envoi, avec une explication.
- **Prix changé ou dates prises entre-temps** : le récapitulatif se recharge et affiche le nouveau prix ou
  l'indisponibilité, sans rien envoyer.
- Onglet « Mes réservations » pour tout compte (chacun est locataire).

## Écrans du propriétaire, de l'agence et du chauffeur (tâche 5.8)

| Écran | Adresse | Contenu |
| --- | --- | --- |
| Demandes reçues | `/compte/demandes[?statut=…&agence=…]` | Onglets « À traiter » (échéance la plus proche d'abord), « Paiement attendu », « Payées », « Toutes » ; choix d'une agence pour qui en gère ; prochaine étape (« Répondre dans 3 h », « Chauffeur à affecter ») ; 20 par page |
| Détail | `/compte/demandes/<id>` | Délai de réponse, locataire (vérifications, ancienneté, locations terminées, message), dates et disponibilité, versement au départ (prix, commission, caution à part), réponse, chauffeur |
| Annulation | `/compte/demandes/<id>/annuler` | Conséquences (remboursement total, dates libérées, annulation tracée), motif obligatoire, précisions internes |
| Mes missions | `/compte/missions[?periode=passees]` | Missions à venir ou passées du chauffeur : véhicule et plaque, client, lieu de prise en charge, appel du client une fois payée ; jamais de montant |
| Mission | `/compte/missions/<id>` | Détail d'une mission ; une mission retirée ou annulée n'est plus visible |

- **Onglets du menu** : « Demandes reçues » pour un propriétaire particulier, un titulaire ou un gérant d'agence ;
  « Mes missions » pour un chauffeur d'agence, qui ne voit jamais les demandes. Les adresses sont celles des
  notifications envoyées par l'API.
- **Accepter** se fait en un clic : le texte rappelle que les dates sont bloquées et que les demandes qui chevauchent
  sont refusées. Si les dates ne sont plus libres (`available: false`), seul le refus est proposé, avec le motif
  « Véhicule indisponible » déjà choisi.
- **Refuser** demande un motif ; le commentaire est montré au locataire, sauf pour « Profil du locataire non adapté »
  (l'écran le précise). Une réponse refusée par l'API (demande expirée ou retirée entre-temps) est affichée telle quelle.
- **Chauffeur** : carte affichée pour une location avec chauffeur d'une agence, acceptée ou payée. Les chauffeurs sans
  permis vérifié ou déjà en mission sur ces dates sont grisés, avec la raison ; affecter, changer ou retirer.
- **Calendrier du véhicule** : les jours d'une réservation acceptée apparaissent « réservé », avec « Voir la
  réservation » à la place de « Débloquer ».

## Contrat et états des lieux (phase 7)

Le contrat, l'état des lieux de départ et celui de retour ont leurs écrans sous chaque réservation, pour le
locataire, le loueur et le chauffeur : voir [`ETATS_DES_LIEUX.md`](ETATS_DES_LIEUX.md#écrans-tâches-75-à-77).
Le détail d'une réservation payée montre la carte du contrat et l'avancement des états des lieux ; ses étapes
vont jusqu'à « État des lieux de départ » puis « Retour et caution ».

## Chauffeurs d'agence

Parcours, erreurs et critères : [CU-AG-02](cas-utilisation/CU-AG-02-chauffeur.md). Droits : [`AGENCES.md`](AGENCES.md).

- Seule une **location avec chauffeur d'une agence** reçoit un chauffeur (`bookings.driver_id`), une fois la
  demande acceptée ou payée, avant le départ. Un propriétaire particulier conduit lui-même ou s'organise.
- Le chauffeur doit être membre `DRIVER` de l'agence (422 sinon) et avoir un **permis vérifié** (422 sinon).
- Un chauffeur n'a **jamais deux missions actives qui se chevauchent** : contrainte d'exclusion en base
  (`bookings_driver_no_overlap`), 409 `DRIVER_UNAVAILABLE`, même pour deux affectations simultanées.
- **Ce que voit le chauffeur** (`GET /bookings/missions`) : véhicule avec son immatriculation, dates, ville et
  quartier de remise, prénom et initiale du locataire ; nom complet et téléphone seulement une fois la
  réservation payée. Jamais de prix, de caution ni de commission, ni les demandes.
- Il est prévenu (application et e-mail, sans SMS) quand il est affecté, changé ou retiré, et quand la
  réservation est annulée ou expire.

| Route | Qui | Rôle |
| --- | --- | --- |
| `GET /api/v1/bookings/received/{id}/drivers` | Titulaire ou gérant | Chauffeurs de l'agence : permis vérifié, libre sur les dates, déjà affecté |
| `PUT /api/v1/bookings/received/{id}/driver` | Titulaire ou gérant | Affecter ou changer le chauffeur |
| `DELETE /api/v1/bookings/received/{id}/driver` | Titulaire ou gérant | Retirer le chauffeur |
| `GET /api/v1/bookings/missions?period=upcoming\|past` | Chauffeur | Mes missions, 20 par page |
| `GET /api/v1/bookings/missions/{id}` | Chauffeur affecté | Détail d'une mission (404 sinon) |

## Avis

Détail et décisions de la phase 8 dans [`AVIS.md`](AVIS.md) ([CU-AVI-01](cas-utilisation/CU-AVI-01-laisser-avis.md) à [CU-AVI-03](cas-utilisation/CU-AVI-03-signaler-avis.md)).

- Seul un locataire ou un propriétaire ayant **réellement effectué la location** (état des lieux de départ
  signé) peut laisser un avis.
- Les avis sont **croisés** : le locataire note le véhicule et le propriétaire, le propriétaire note le
  locataire.
- Un avis est **publié en même temps que celui de l'autre partie**, ou **14 jours après la fin de la location** si
  l'autre partie n'a pas écrit le sien. Aucun des deux ne peut donc répondre à l'avis de l'autre en le lisant d'abord.
