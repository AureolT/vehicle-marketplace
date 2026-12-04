# Administration et litiges (phase 9)

L'opératrice de Dohoun dispose d'un espace pour suivre la plateforme et trancher ce que les règles
automatiques ne règlent pas : les litiges entre locataire et loueur, les avis signalés, les virements
bloqués, les comptes et les annonces à suspendre. Les parties d'une réservation ouvrent et suivent un
litige depuis leur compte. Parcours détaillés, erreurs et critères d'acceptation :
[CU-LIT-01 Ouvrir et suivre un litige](cas-utilisation/CU-LIT-01-ouvrir-litige.md),
[CU-LIT-02 Trancher un litige](cas-utilisation/CU-LIT-02-trancher-litige.md),
[CU-ADM-01 Tableau de bord et files de travail](cas-utilisation/CU-ADM-01-tableau-de-bord.md),
[CU-ADM-02 Modérer les avis signalés](cas-utilisation/CU-ADM-02-moderer-avis.md),
[CU-ADM-03 Versements et paiements à traiter](cas-utilisation/CU-ADM-03-versements.md),
[CU-ADM-04 Comptes, annonces, villes et journal d'audit](cas-utilisation/CU-ADM-04-comptes-annonces.md).

```mermaid
flowchart LR
    A[Location en cours<br/>ou terminée depuis moins de 7 jours] -- "une partie ouvre" --> C[Litige ouvert]
    B[Retenue sur la caution<br/>contestée] -- automatique --> C
    C --> D[Réponse de l'autre partie<br/>sous 48 h]
    D --> E[Analyse par l'opératrice<br/>états des lieux, contrat, échanges]
    C -- "48 h sans réponse" --> E
    E --> F[Décision motivée<br/>caution, remboursement]
    F --> G[Virements<br/>et dette éventuelle du loueur]
    C -- "retiré par qui l'a ouvert" --> H[Clos sans décision]
```

## Décisions (3 décembre 2026)

Les délais sont des **réglages** qu'on peut changer sans toucher au code ; ce sont des choix de départ, à
revoir avec l'usage.

| Sujet | Décision |
| --- | --- |
| Opératrice | Le rôle `ADMIN` existant (créé par la commande `create-admin`). Une seule famille de droits au lancement. Chaque action de l'opératrice est inscrite au journal d'audit avec son identité. Espace sous `/compte/administration` |
| Qui ouvre un litige | Les parties de la réservation : le locataire ; le propriétaire, ou le titulaire ou un gérant de l'agence. Jamais le chauffeur |
| Quand | Pendant la location (en cours) et jusqu'à **7 jours** après sa fin. Le loueur peut aussi signaler un **locataire absent**, de l'heure du départ à la fin de la période, tant que l'état des lieux de départ n'est pas signé. Avant le départ, c'est une annulation, pas un litige |
| Retenue contestée | La contestation d'une retenue sur la caution ouvre **automatiquement** un litige « Désaccord sur la caution » ; s'il y en a déjà un ouvert sur la réservation, la retenue s'y ajoute |
| Motifs | Désaccord sur la caution (automatique), véhicule non conforme ou en panne, locataire absent au départ, retard ou véhicule non rendu, autre. Une description est obligatoire |
| Un litige à la fois | Un seul litige ouvert par réservation ; un nouveau peut être ouvert après la décision, dans le délai |
| Réponse | L'autre partie a **48 h** pour répondre ; sans réponse, le litige passe quand même en analyse |
| Décision | Visée **5 jours** après l'ouverture : l'échéance est affichée aux parties et à l'opératrice, rien n'est décidé automatiquement |
| Échanges | Un fil de messages entre les deux parties et l'opératrice, lu par les trois ; 2 000 caractères, jusqu'à 5 photos ou PDF par message, non modifiables. Fichiers privés, liens de lecture signés valables 5 minutes |
| Dossier de l'opératrice | Réservation, contrat, états des lieux de départ et de retour (photos comparées), paiements et virements, historique de la réservation et échanges |
| Argent bloqué | Une retenue contestée reste conservée (déjà le cas). Un litige ouvert par le **locataire** fait attendre les versements de la réservation pas encore partis. Un litige ouvert par le **loueur** avant la restitution de la caution la fait attendre en entier |
| Contenu de la décision | Une **part de la caution versée au loueur** (de 0 à la caution encore conservée ; le reste est rendu au locataire), un **remboursement au locataire sur le prix** (de 0 à ce qu'il a payé, moins ce qui lui a déjà été rendu) et une **explication** visible des deux parties (obligatoire) |
| Locataire absent | La décision propose par défaut la règle de l'annulation tardive (caution et 50 % du prix rendus, le reste versé au loueur moins la commission), modifiable ; la réservation est annulée avec le motif « Locataire absent » |
| Remboursement décidé | Versé tout de suite au locataire. Dohoun rend sa commission sur la part remboursée ; le reste est retiré du versement du loueur s'il n'est pas parti, sinon il devient une **dette** retenue sur ses versements suivants (le mécanisme existe depuis la phase 6) |
| Retrait | Qui a ouvert le litige peut le retirer avant la décision. Retirer un désaccord sur la caution vaut acceptation de la retenue |
| Appel | Pas d'appel dans l'application : la décision est définitive sur Dohoun ; elle rappelle que le recours hors plateforme reste possible |
| Avis signalés | L'opératrice **conserve** l'avis, **masque un passage** (remplacé par « [passage retiré par la modération] ») ou **masque l'avis** entier. Tous les signalements de l'avis sont clos ensemble. Un avis masqué peut être rétabli. L'auteur, la personne notée et ceux qui ont signalé sont prévenus |
| Versements à traiter | Virements « à corriger » et en attente de solde : l'opératrice voit le motif et **relance** l'envoi (les essais repartent de zéro). Elle ne change jamais le compte de destination : seul le bénéficiaire le fait, avec un code SMS |
| Paiements mis de côté | Montant ou devise reçus différents de l'attendu ([CU-PAI-01](cas-utilisation/CU-PAI-01-paiement-reservation.md), erreur 7). L'état redemandé à FeexPay porte le montant : il est comparé depuis la tâche 9.3. L'opératrice voit ces paiements et les **rembourse en totalité** ; la réservation reste non confirmée |
| Soldes négatifs | Liste des bénéficiaires qui ont une dette, avec ce qui a déjà été retenu. Lecture seule |
| Comptes | Recherche par nom, e-mail ou téléphone ; fiche avec rôles, vérification, agence, réservations, annulations par le loueur sur 90 jours, litiges et signalements. **Suspension** avec un motif obligatoire, puis **réactivation** (l'API existe). Une suspension ferme les sessions ; les demandes en attente du compte sont refusées ou retirées ; les réservations payées se poursuivent |
| Annonces | Suspendre une annonce publiée avec un motif visible du loueur, puis la rétablir. Les réservations déjà acceptées ne changent pas |
| Villes | Ajouter une ville, l'activer ou la désactiver, changer l'ordre. Une ville n'est jamais supprimée |
| Réglages | **Lecture seule** au lancement : commission, délais et plafonds tels que configurés. Les changer reste un déploiement ; un écran pour les modifier vient après le MVP |
| Journal d'audit | Lecture seule, filtres par type d'action, compte, référence et période, 50 événements par page. Personne ne le modifie ni ne le supprime |
| Tableau de bord | Files de travail avec leur nombre et l'ancienneté de la plus ancienne : identités, agences et véhicules à vérifier (existants), litiges (prochaine échéance), avis signalés, versements et paiements à traiter. Chiffres du mois : réservations confirmées, montants payés, commission, annonces publiées |
| SMS | Aucun nouvel envoi : les litiges et la modération préviennent dans l'application et par e-mail |

## Réglages

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `DISPUTE_WINDOW_DAYS` | 7 | Jours après la fin de la location pendant lesquels une partie peut ouvrir un litige |
| `DISPUTE_RESPONSE_HOURS` | 48 | Heures laissées à l'autre partie pour répondre |
| `DISPUTE_DECISION_DAYS` | 5 | Jours après l'ouverture où la décision est attendue (échéance affichée) |

## Notifications ajoutées

| Événement | Destinataire | Famille |
| --- | --- | --- |
| Litige ouvert (y compris par une retenue contestée) | L'autre partie (propriétaire, ou titulaire et gérants) | Réservations |
| Nouveau message dans un litige | Les autres participants (pas l'auteur) | Réservations |
| Litige retiré | L'autre partie | Réservations |
| Décision rendue | Locataire ; propriétaire, ou titulaire et gérants | Réservations |
| Avis modéré (passage ou avis masqué, avis rétabli) | L'auteur et la personne notée | Avis |
| Signalement examiné | Ceux qui ont signalé l'avis | Avis |
| Annonce suspendue ou rétablie par l'opératrice | Propriétaire, ou titulaire et gérants | Compte et sécurité |
| Compte suspendu (avec le motif) ou réactivé | Le compte | Compte et sécurité |
| Paiement mis de côté remboursé | Le locataire | Paiements |

L'opératrice n'est pas prévenue par e-mail : les files du tableau de bord lui montrent ce qui attend.

## API des litiges (tâche 9.2)

| Route | Qui | Rôle |
| --- | --- | --- |
| `GET /api/v1/bookings/{id}/disputes` | Parties (locataire ; propriétaire, titulaire ou gérant) | Litiges de la réservation, du plus récent au plus ancien, avec leurs messages, et `canOpen` : les motifs que ce compte peut choisir, ou la raison du refus. 404 pour les autres comptes, chauffeur compris |
| `POST /api/v1/bookings/{id}/disputes` | Parties | Multipart : `reason` (`VEHICLE_PROBLEM`, `LATE_RETURN`, `OTHER` pendant la location et 7 jours après ; `RENTER_NO_SHOW` pour le loueur, après l'heure du départ d'une réservation confirmée), `description`, jusqu'à 5 pièces `files`. 409 hors délai ou motif, `DISPUTE_ALREADY_OPEN` si un litige est ouvert. Un litige du locataire fait attendre les versements pas encore partis |
| `GET /api/v1/disputes/{id}` | Parties, opératrice | Litige, échanges, pièces (liens signés, 5 minutes), décision. Le locataire ne voit pas la part de la commission, la dette ni le versement du loueur |
| `POST /api/v1/disputes/{id}/messages` | Parties, opératrice | Multipart : `body`, jusqu'à 5 `files`. La première réponse de l'autre partie met le litige en analyse. 409 `DISPUTE_CLOSED` une fois tranché ou retiré. 30 messages par heure |
| `POST /api/v1/disputes/{id}/withdraw` | Qui a ouvert le litige | Les versements retenus repartent (ou attendent le compte de versement). Le locataire accepte la retenue contestée ; le loueur ne retire pas un litige qui porte une retenue contestée (409) et la caution retenue est réglée selon l'état des lieux de retour |
| `GET /api/v1/admin/disputes?state=open\|closed&page=` | ADMIN | File par date de décision visée (`overdue` si dépassée), ou litiges clos, 20 par page |
| `GET /api/v1/admin/disputes/{id}` | ADMIN | Dossier : litige, réservation, contrat, états des lieux et photos, paiements, virements, historique, et `limits` (caution encore conservée, remboursement maximal, versements retenus, proposition) |
| `POST /api/v1/admin/disputes/{id}/preview` | ADMIN | Montants d'une décision sans l'enregistrer ; 400 au-delà des limites |
| `POST /api/v1/admin/disputes/{id}/decision` | ADMIN | `depositToOwnerAmount`, `renterRefundAmount`, `decision` (explication). Crée les virements et les mouvements ; 409 `DISPUTE_CLOSED` pour une seconde décision |

Le règlement du retour appelle le litige avant de rendre la caution : une contestation ouvre un litige
automatique « Désaccord sur la caution » (ou s'ajoute au litige ouvert) et retient les versements ; un
litige ouvert par le loueur fait attendre toute la caution, quelle que soit la réponse du locataire. Sans
réponse dans le délai (48 h), la tâche de fond met le litige en analyse.

## API de l'administration (tâche 9.3)

Toutes les routes demandent le rôle `ADMIN` (403 sinon) et chaque action est inscrite au journal d'audit
avec l'identité de l'opératrice.

| Route | Rôle |
| --- | --- |
| `GET /api/v1/admin/dashboard` | Files (vérifications de personnes, d'agences et de véhicules ; litiges avec la prochaine décision due et ceux en retard ; avis signalés ; virements à corriger et en attente de solde ; paiements mis de côté) avec leur nombre et l'ancienneté du plus ancien élément. Chiffres du mois au Bénin : réservations confirmées, paiements reçus, commission (moins celle rendue), annonces publiées dont celles d'agences |
| `GET /api/v1/admin/money` | Chiffres du jour, virements à corriger (`retryable` et `blockedBy`), virements en attente de solde groupés par réseau avec le total, paiements mis de côté, soldes négatifs. Numéros masqués |
| `POST /api/v1/admin/transfers/{id}/retry` | Remet à envoyer, essais à zéro, vers le compte actuel. 409 pour un virement reçu, en cours ou peut-être envoyé ; pour un versement dont le compte n'a pas changé depuis le refus ; pour un remboursement dont le locataire n'a pas choisi de réseau. Des essais épuisés sans réponse repartent vers la même destination, avec la même clé |
| `POST /api/v1/admin/transfers/retry-waiting` | `network` : relance les virements de ce réseau en attente de solde ou de réglage de l'agrégateur (409 s'il n'y en a aucun) |
| `POST /api/v1/admin/payments/{id}/refund` | Rembourse en totalité un paiement mis de côté (le montant reçu ; dans une autre devise, le montant d'origine), une seule fois (409 ensuite) ; le locataire est prévenu |
| `GET /api/v1/admin/reviews?state=reported\|hidden` | Avis signalés (le plus ancien signalement ouvert en tête) ou masqués, avec l'avis entier, les signalements et la réservation (et ses litiges) |
| `POST /api/v1/admin/reviews/{id}/moderation` | `action` : `KEEP`, `MASK_PASSAGE` (avec `passage`, 400 s'il n'est pas dans le commentaire) ou `HIDE`. Tous les signalements ouverts sont clos (409 s'il n'y en a plus) ; l'auteur, la personne notée et ceux qui ont signalé sont prévenus |
| `POST /api/v1/admin/reviews/{id}/restore` | `reason` : rétablit un avis masqué (409 sinon) |
| `GET /api/v1/admin/users` | Recherche par numéro, e-mail, prénom ou nom (existante), avec le motif de suspension |
| `GET /api/v1/admin/users/{id}` | Fiche : rôles, vérifications, agences, réservations comme locataire et comme propriétaire, annulations par le propriétaire sur 90 jours, annonces par statut, litiges, signalements |
| `PATCH /api/v1/admin/users/{id}/status` | Suspension ou réactivation avec un motif, communiqué au compte. 409 sur son propre compte ou un compte déjà dans cet état. La suspension ferme les sessions, refuse les demandes reçues en attente et retire celles envoyées |
| `GET /api/v1/admin/vehicles` | Recherche par marque, modèle, plaque, propriétaire ou agence, filtre par statut |
| `POST /api/v1/admin/vehicles/{id}/suspend` | `reason` : suspend une annonce publiée (409 sinon). Le loueur voit le motif et ne peut ni renouveler ses documents ni changer la plaque tant qu'elle est suspendue par l'équipe |
| `POST /api/v1/admin/vehicles/{id}/reinstate` | `reason` : republie une annonce suspendue par l'équipe ; si un document a expiré entre-temps, elle reste suspendue pour ce motif et le loueur peut envoyer des documents à jour |
| `GET/POST /api/v1/admin/cities`, `PATCH /admin/cities/{id}`, `PUT /admin/cities/order` | Villes du pays, actives ou non ; ajout (409 en double), renommage, activation, ordre complet |
| `GET /api/v1/admin/settings` | Réglages en lecture seule (variables d'environnement et règles du code), sans aucun secret |
| `GET /api/v1/admin/audit` | Journal filtré par début d'action, compte, cible, référence (`DH-…` avec ses paiements et virements, `LIT-…`) et période ; 50 par page |

**Contrôle du montant reçu** : la route d'état de FeexPay rend le montant (et la devise, celle de la
boutique par défaut). Un paiement Mobile Money reçu pour un autre montant, une carte reçue pour un montant
inférieur (les frais de la carte peuvent s'y ajouter) ou une autre devise : le paiement passe « mis de
côté » (`SET_ASIDE`) avec le montant et la devise reçus, rien n'est confirmé ni versé, et la réservation
attend toujours son paiement. Le locataire voit pourquoi et peut payer de nouveau.

## Écrans (tâches 9.4 à 9.7)

| Écran | Adresse | Contenu |
| --- | --- | --- |
| Signaler un problème | `/compte/reservations/<id>/litige`, `/compte/demandes/<id>/litige` | Motifs permis à ce moment (« Locataire absent » pour le loueur après l'heure du départ), description, jusqu'à 5 photos ou PDF ; un litige déjà ouvert s'affiche à la place du formulaire |
| Suivi du litige | Mêmes adresses, et la carte « Litige » de la réservation | Référence `LIT-…`, statut, date limite de réponse, fil des échanges avec les pièces (liens de 5 minutes), réponse, retrait par celui qui l'a ouvert, décision et montants (sans la commission pour le locataire) |
| Tableau de bord | `/compte/administration` | Files à traiter (nombre, ancienneté du plus ancien, « Rien à traiter » si vide, en avant si en retard) et chiffres du mois. Onglet « Administration » de l'espace compte, pour le rôle `ADMIN` seulement. Une file en retard est aussi signalée par e-mail ([`SURVEILLANCE.md`](SURVEILLANCE.md#alerte-de-lopératrice)) |
| Litiges | `/compte/administration/litiges`, `…/litiges/<id>` | File triée par échéance ; dossier (réservation, contrat, états des lieux comparés, paiements, échanges, historique), message aux parties, calcul des montants puis décision avec explication ; lien vers le journal d'audit du litige |
| Avis signalés | `/compte/administration/avis` | Avis regroupés avec leurs motifs ; conserver, masquer un passage cité ou masquer l'avis, avec un motif ; avis masqués rétablissables |
| Argent | `/compte/administration/argent` | Virements à corriger et en attente de solde (relance), paiements mis de côté (remboursement en totalité), soldes négatifs |
| Comptes | `/compte/administration/comptes`, `…/comptes/<id>` | Recherche par numéro, e-mail, prénom ou nom ; fiche (rôles, vérification, réservations, annulations sur 90 jours, litiges, signalements), suspension motivée et réactivation ; données personnelles (10.6) : copie des données, suppression à la demande de la personne avec un motif, annulation avant l'effacement |
| Invitations | `/compte/administration/invitations`, `…/invitations/<id>` | Bêta fermée (10.6) : création d'un code (libellé, nombre de comptes, date de fin), code et lien d'inscription montrés une seule fois ; liste avec état ; comptes créés par un code et désactivation ([`BETA.md`](BETA.md)) |
| Annonces | `/compte/administration/annonces` | Recherche et filtre par statut ; suspension motivée d'une annonce publiée (motif montré au loueur) et rétablissement |
| Villes | `/compte/administration/villes` | Ajout, renommage, masquage et ordre des villes du Bénin |
| Réglages | `/compte/administration/reglages` | Valeurs en vigueur par groupe, en lecture seule |
| Journal | `/compte/administration/journal` | Filtres par action, compte, cible, référence et période ; 50 événements par page |

Parcours rejoués dans le navigateur : `e2e/tests/disputes.spec.ts` (litige ouvert, réponse, décision, journal,
comptes, annonces, argent, villes, réglages) et `e2e/tests/reviews.spec.ts` (avis signalé puis masqué).

## Tâches

| Tâche | Contenu |
| --- | --- |
| 9.0 | Cas d'utilisation, décisions et réglages (ce document) |
| 9.1 | Modèle de données : litiges, messages et pièces, décisions ; motifs de suspension ; mouvements d'un remboursement décidé |
| 9.2 | Litiges côté API : ouverture (dont la retenue contestée), échanges, argent bloqué, retrait, décision et ses virements |
| 9.3 | Administration côté API : tableau de bord, avis signalés, versements et paiements à traiter (avec le contrôle du montant reçu), comptes, annonces, villes, réglages, journal d'audit |
| 9.4 | Écrans des litiges pour les parties : ouvrir depuis la réservation, suivre et échanger |
| 9.5 | Écrans de l'opératrice : tableau de bord, litiges et décision |
| 9.6 | Écrans de l'opératrice : avis signalés, versements et paiements à traiter |
| 9.7 | Écrans de l'opératrice : comptes, annonces, villes, réglages, journal d'audit |
| 9.8 | Tests des critères d'acceptation, parcours dans le navigateur, documentation et clôture (v0.9.0) |
