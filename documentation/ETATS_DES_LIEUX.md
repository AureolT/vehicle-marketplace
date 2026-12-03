# Contrat et états des lieux (phase 7)

Le contrat fixe les règles de la location ; l'état des lieux de départ, signé des deux côtés, démarre la
location et déclenche le versement ; l'état des lieux de retour décide de la caution. Parcours détaillés,
erreurs et critères d'acceptation :
[CU-CON-01 Contrat](cas-utilisation/CU-CON-01-contrat.md),
[CU-EDL-01 État des lieux de départ](cas-utilisation/CU-EDL-01-etat-des-lieux-depart.md),
[CU-EDL-02 État des lieux de retour et caution](cas-utilisation/CU-EDL-02-etat-des-lieux-retour.md).

```mermaid
flowchart LR
    A[Réservation confirmée<br/>contrat figé] --> B[État des lieux de départ<br/>rempli par le loueur]
    B --> C{Le locataire signe ?}
    C -- "différence signalée" --> B
    C -- oui --> D[Location en cours<br/>versement au loueur]
    A -- "rien de rempli à midi<br/>le jour du départ" --> X[Véhicule non remis<br/>remboursement total]
    D --> E[État des lieux de retour<br/>retenue éventuelle]
    E --> F{Réponse du locataire<br/>sous 48 h}
    F -- "accepte, ou sans réponse" --> G[Terminée<br/>caution rendue moins la retenue]
    F -- conteste --> H[Terminée<br/>part non contestée rendue<br/>retenue bloquée : litige]
    D -- "pas d'état des lieux<br/>48 h après la fin" --> I[Terminée<br/>caution rendue en totalité]
```

## Décisions (3 décembre 2026)

Comme pour les paiements, les délais sont des **réglages** qu'on peut changer sans toucher au code ; ce
sont des choix de départ, à revoir avec l'usage.

| Sujet | Décision |
| --- | --- |
| Contrat | Généré par le serveur à partir d'un modèle versionné et des données figées de la réservation ; figé à la confirmation (paiement), avec son empreinte SHA-256 |
| Acceptation du contrat | Le loueur l'accepte en acceptant la demande, le locataire en payant : les deux écrans le disent et montrent le projet de contrat. Pas de signature séparée |
| Qui remplit l'état des lieux | Le propriétaire particulier ; pour une agence, le titulaire, un gérant ou le chauffeur affecté à la réservation |
| Ouverture | La veille du départ à 00 h 00 (heure du Bénin), jusqu'au dernier jour de location |
| Contenu | Kilométrage, carburant, propreté, équipements, **8 photos obligatoires** (voir plus bas), dégâts déjà présents avec photo |
| Signature du locataire | Dans l'application s'il est connecté (un clic) ; sinon sur le téléphone du loueur avec un **code SMS** envoyé à son numéro vérifié |
| Désaccord au départ | Le locataire signale une différence (commentaire obligatoire) ; le loueur corrige et renvoie. Rien ne démarre sans la signature du locataire |
| Véhicule non remis | Si aucun état des lieux de départ n'est envoyé à **12 h 00** le jour du départ, le locataire peut le déclarer : annulation par le loueur, remboursement total |
| Retenue sur la caution | Demandée par le loueur à l'état des lieux de retour : montant (au plus la caution), motif, explication, justificatif facultatif (devis, photo) |
| Réponse du locataire | Sous **48 h** : il accepte (retenue versée au loueur, reste rendu) ou conteste (reste rendu tout de suite, retenue bloquée jusqu'à la décision de l'opératrice, phase 9) |
| Sans réponse | Au bout de 48 h, l'état des lieux de retour est **accepté tacitement** ; rappel 24 h avant |
| Sans état des lieux de retour | **48 h après la fin** de la location, la réservation est terminée et la caution rendue en totalité ; le loueur est prévenu 24 h avant |
| Commission sur une retenue | Aucune : une retenue dédommage le loueur, la plateforme ne la commissionne pas ; les frais du virement suivent `PAYOUT_FEES_PAID_BY` |
| Kilométrage dépassé, carburant, retard, nettoyage | Pas de tarif automatique : le loueur les inclut dans la retenue, avec le motif ; l'écran montre les kilomètres parcourus et ceux inclus |
| Locataire absent au départ | Hors phase 7 : signalé par le loueur à l'opératrice (litiges, phase 9) |

## Contrat

Contenu, figé à la confirmation :

- **Parties** : propriétaire particulier (nom, identité vérifiée) ou agence (nom, ville, agence vérifiée,
  représentée par son titulaire) ; locataire (nom, identité et permis vérifiés ou location avec chauffeur).
- **Véhicule et période** : marque, modèle, année, couleur, immatriculation, lieu de remise, dates de
  départ et de retour, avec ou sans chauffeur.
- **Prix** : prix de la location et son détail, caution, commission prélevée sur le versement du loueur.
- **Conditions** : usage (le véhicule reste au Bénin sauf accord écrit), kilométrage inclus, carburant
  rendu au niveau du départ, caution et retenues, politique d'annulation figée, sinistre et panne, états
  des lieux, rôle de Dohoun (intermédiaire qui conserve les fonds, pas loueur).
- **Acceptations** : loueur (date de l'acceptation de la demande, par qui pour une agence), locataire
  (date du paiement).

Le texte des conditions est un **texte de travail à faire relire par un juriste** avant la mise en ligne,
comme les conditions d'utilisation. Chaque version du modèle a un numéro ; une réservation garde la version
de sa confirmation.

Le contrat se consulte dans l'application (locataire, loueur, gérants et chauffeur affecté, sans les montants
pour le chauffeur) et se télécharge en PDF, produit à partir du contrat figé. L'e-mail de confirmation
contient le lien vers le contrat.

## API du contrat (tâche 7.2)

| Méthode | Route | Rôle |
| --- | --- | --- |
| `GET` | `/api/v1/bookings/{id}/contract` | Projet (`DRAFT`) avant le paiement, contrat figé (`ACCEPTED`) ensuite ; 409 `CONTRACT_UNAVAILABLE` sans paiement |
| `GET` | `/api/v1/bookings/{id}/contract/pdf` | Le même en PDF (`attachment`, `Cache-Control: private, no-store`), téléchargement inscrit au journal |

Réservées aux parties (404 sinon) ; le chauffeur affecté voit le contrat figé sans prix ni clauses d'argent.
Le contrat est produit juste après la confirmation (`ContractsService.freeze`), hors de la transaction du
paiement pour ne jamais la bloquer ; à défaut, à la première consultation, avec les mêmes dates
(acceptation du loueur = réponse à la demande, du locataire = paiement), donc la même empreinte. Une
empreinte qui ne correspond plus au contenu enregistré donne une erreur 500 et une alerte dans les journaux.
Le PDF est produit par `pdfkit` avec les polices standard.

## API de l'état des lieux de départ (tâche 7.3)

Routes sous `/api/v1/bookings/{id}/inspections/{kind}`, `kind` = `departure` ou `return` (retour,
tâche 7.4, ci-dessous) :

| Méthode | Route | Qui | Rôle |
| --- | --- | --- | --- |
| `GET` | `` | Parties | État : partie, période d'ouverture, `editable`, `signable`, téléphone masqué du locataire, déclaration « non remis » ; l'état des lieux (photos en liens signés de 5 min, dégâts, remarques, `missing`). Le locataire ne voit rien avant l'envoi |
| `PUT` | `` | Loueur, chauffeur | Relevés : kilométrage, carburant, propreté, équipements, remarque |
| `POST` | `/files` | Loueur, chauffeur | Photo (`multipart`, `kind`, `damageId` pour une photo de dégât) ; JPEG, PNG ou WebP, 8 Mo ; une vue reprise remplace la précédente ; heure fixée par le serveur |
| `DELETE` | `/files/{fileId}` | Loueur, chauffeur | Retire une photo |
| `POST` | `/damages` | Loueur, chauffeur | Ajoute un dégât déjà présent (zone, description) |
| `DELETE` | `/damages/{damageId}` | Loueur, chauffeur | Retire un dégât et ses photos |
| `POST` | `/submit` | Loueur, chauffeur | Envoie (vaut signature du loueur) ; 422 `INSPECTION_INCOMPLETE` avec la liste de ce qui manque |
| `POST` | `/reopen` | Loueur, chauffeur | Reprend un état des lieux envoyé, pas encore signé |
| `POST` | `/signature-code` | Loueur, chauffeur | Envoie le code SMS au téléphone vérifié du locataire ; 409 `PHONE_NOT_VERIFIED` sans téléphone vérifié |
| `POST` | `/sign` | Locataire (`APP`), ou loueur/chauffeur avec `code` (`SMS_CODE`) | Signe la `version` lue ; 409 `INSPECTION_CHANGED` si elle a changé |
| `POST` | `/difference` | Locataire | Signale une différence (commentaire) : retour en brouillon, loueur et chauffeur prévenus |

« Loueur » = propriétaire, ou titulaire et gérants de l'agence ; « chauffeur » = chauffeur affecté. Les
autres comptes reçoivent 404, le locataire 403 sur les routes de saisie. Hors de la période (veille du
départ jusqu'à la fin de la location, réservation `CONFIRMED`), la saisie répond 409 `INSPECTION_CLOSED`.
Toutes les modifications verrouillent la réservation puis l'état des lieux (`SELECT … FOR UPDATE`) : rien
ne change entre l'envoi et la signature. La signature passe la réservation en `IN_PROGRESS` (`startedAt`),
crée le versement de départ (`DEPARTURE`) et prévient les deux parties (`RENTAL_STARTED`).

**Véhicule non remis** : `POST /api/v1/bookings/mine/{id}/not-provided` (locataire), à partir de 12 h le
jour du départ, si aucun état des lieux de départ n'a été envoyé (même rouvert ensuite). La réservation est
annulée côté loueur (`VEHICLE_NOT_PROVIDED`) avec remboursement complet ; 409 avant l'heure ou après un envoi.

## API de l'état des lieux de retour (tâche 7.4)

Mêmes routes avec `kind` = `return`, ouvertes du démarrage de la location (signature du départ) jusqu'à
la clôture automatique, 48 h après la fin (409 `INSPECTION_CLOSED` en dehors). Ce qui change :

| Route | Au retour |
| --- | --- |
| `GET` | Ajoute l'état des lieux de départ signé (`departure`, photos comprises) pour comparer, les kilomètres parcourus et inclus (`mileage`), le délai de réponse (`respondBy`), la retenue, et `contestable` pour le locataire |
| `PUT` | Accepte `retention` : `{ amount, reason, comment }` (montant entier, au plus la caution ; motif `DAMAGE`, `FUEL`, `MILEAGE`, `CLEANING`, `LATE_RETURN` ou `OTHER` ; explication obligatoire), ou `null` pour l'annuler ; 400 sinon, et 400 au départ |
| `POST /files` | Le justificatif `RETENTION_PROOF` (image ou PDF) |
| `POST /submit` | Exige aussi un kilométrage au moins égal à celui du départ (422) ; fixe `respondBy` (48 h) et prévient le locataire (`RETURN_TO_REVIEW`) |
| `POST /sign` | Le locataire accepte (application, ou code SMS sur le téléphone du loueur) ; 409 après `respondBy` |
| `POST /contest` | Nouvelle, retour seulement : le locataire conteste la retenue depuis son compte, explication obligatoire ; 409 sans retenue ou après `respondBy` |
| `POST /difference` | 409 au retour : accepter ou contester |

**Règlement de la caution** (`ReturnSettlementService`), dans la transaction de la réponse, sous le
verrou de la réservation : la réservation passe à Terminée (`completedAt`), la caution moins la retenue
est remboursée (`DEPOSIT_RETURN`, au numéro du paiement) ; la retenue acceptée est versée au bénéficiaire
sans commission (`DEPOSIT_RETENTION`, dette déduite) ; contestée, elle reste conservée (litige, phase 9).
Les deux parties sont prévenues (`RENTAL_COMPLETED`, `RETENTION_CONTESTED` pour le loueur).

**Délais** (`InspectionDeadlinesService`) : programmés à l'heure exacte dans la file `payments`
(`inspection-deadline`), rattrapés par son balayage toutes les 2 minutes, décidés sous le verrou de la
réservation (une réponse et un délai simultanés ne règlent la caution qu'une fois) :

| Moment | Effet |
| --- | --- |
| `respondBy` − 24 h | Rappel au locataire (`RETURN_RESPONSE_REMINDER`), une fois par envoi |
| `respondBy` | Acceptation tacite (`TACIT`) : même règlement qu'une acceptation |
| Fin + 24 h, sans retour envoyé | Rappel au loueur (`RETURN_INSPECTION_REMINDER`), une fois |
| Fin + 48 h, sans retour envoyé | Location terminée, caution rendue en totalité ; un brouillon ne retient rien |

Une réponse arrivée après `respondBy` déclenche l'acceptation tacite et reçoit 409.

## Écrans (tâches 7.5 à 7.7)

Les trois espaces ont les mêmes écrans, sous leur réservation : `/compte/reservations/<id>` (locataire),
`/compte/demandes/<id>` (loueur, titulaire ou gérant d'agence) et `/compte/missions/<id>` (chauffeur affecté).

| Écran | Adresse (sous la réservation) | Contenu |
| --- | --- | --- |
| Contrat | `…/contrat` | Projet avant le paiement (« le contrat sera figé au paiement »), puis contrat accepté : parties, location, conditions, acceptations datées, empreinte SHA-256, « Télécharger le PDF ». Le chauffeur le voit sans montant |
| État des lieux de départ | `…/etat-des-lieux/depart` | Loueur : 8 vues à prendre (l'appareil photo du téléphone s'ouvre), photos en plus, relevés, dégâts avec leur photo, « Signer et envoyer au locataire », puis signature du locataire sur place par code SMS. Locataire : constat, « Je confirme et je signe » ou « Signaler une différence » |
| État des lieux de retour | `…/etat-des-lieux/retour` | Loueur : mêmes saisies avec la photo du départ en regard de chaque vue, kilomètres parcourus et inclus, retenue (montant, motif, explication, devis en photo ou PDF). Locataire : relevés et photos comparés au départ, caution (« Restitué si vous acceptez »), « J'accepte et je signe » ou « Je conteste la retenue », avant le délai affiché |

- **Sur la réservation** : la carte « Contrat de location » apparaît une fois la réservation payée ; avant,
  l'acceptation et le paiement rappellent que l'action vaut acceptation, avec « Voir le projet de contrat ». La
  carte « État des lieux » montre l'avancement du départ puis du retour, avec l'action attendue (« Faire l'état
  des lieux », « Vérifier et signer », « Examiner »). Le locataire y déclare aussi le véhicule non remis.
- **Photos** : réduites dans le navigateur avant l'envoi ; un PDF n'est accepté que pour le justificatif
  d'une retenue. Chaque photo affiche l'heure de réception par le serveur.
- Parcours rejoué dans le navigateur : `e2e/tests/inspection.spec.ts`.

## États des lieux

**Photos obligatoires** (8) : avant, arrière, côté gauche, côté droit, tableau de bord (compteur et
carburant), intérieur avant, intérieur arrière, coffre. Jusqu'à 12 photos en plus et 20 dégâts, chacun
avec une photo.

**Relevés** : kilométrage (entier, obligatoire), carburant (vide, 1/4, 1/2, 3/4, plein), propreté
(propre, à nettoyer, sale), équipements présents (roue de secours, cric, triangle, gilet, papiers du
véhicule), remarque libre.

Statuts d'un état des lieux :

| Statut | Signification |
| --- | --- |
| `DRAFT` | En cours de saisie par le loueur, ou renvoyé après une différence signalée |
| `SUBMITTED` | Envoyé par le loueur (sa signature), en attente du locataire |
| `SIGNED` | Signé par le locataire, ou accepté tacitement (retour) : définitif |
| `CONTESTED` | Retour seulement : retenue contestée, en attente de l'opératrice (phase 9) |

Une réservation a au plus un état des lieux de départ et un de retour (contrainte d'unicité en base). Une
fois signé, un état des lieux ne change plus.

## Photos

- Prises avec l'appareil photo du téléphone depuis le site, réduites à 2000 pixels comme les autres photos,
  envoyées par l'API qui contrôle le type réel et la taille ([`FICHIERS.md`](FICHIERS.md)).
- Stockées dans l'espace privé sous `inspections/<réservation>/<identifiant aléatoire>`, avec leur empreinte
  SHA-256.
- **Horodatées par le serveur** à la réception : la date de l'appareil et les données EXIF ne comptent pas.
- Visibles seulement par les parties de la réservation (locataire, propriétaire, titulaire et gérants de
  l'agence, chauffeur affecté) et par l'opératrice dans un litige ; liens de lecture signés valables
  5 minutes.

## Argent

- **Départ signé** : dans la même opération, la réservation passe à En cours et le versement au départ est
  créé (`PayoutsService.departurePayout`, [CU-PAI-03](cas-utilisation/CU-PAI-03-versement.md)).
- **Retour accepté** (ou tacitement) : remboursement de la caution moins la retenue au locataire (raison
  `DEPOSIT_RETURN`, [CU-PAI-02](cas-utilisation/CU-PAI-02-remboursement.md)) et versement de la retenue au
  bénéficiaire (raison `DEPOSIT_RETENTION`, sans commission, moins la dette éventuelle).
- **Retour contesté** : remboursement immédiat de la part non contestée ; la retenue reste conservée par la
  plateforme jusqu'à la décision de l'opératrice.
- **Véhicule non remis** : annulation par le loueur avec le motif `VEHICLE_NOT_PROVIDED`, remboursement total
  comme toute annulation par le loueur.

Un seul remboursement et un seul versement par réservation et par raison (`dedupeKey` unique).

## Réglages

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `INSPECTION_OPENS_DAYS_BEFORE` | 1 | Jours avant le départ où l'état des lieux de départ peut commencer |
| `VEHICLE_NOT_PROVIDED_AFTER_HOUR` | 12 | Heure du jour de départ (heure du Bénin) après laquelle le locataire peut déclarer le véhicule non remis |
| `RETURN_RESPONSE_HOURS` | 48 | Délai de réponse du locataire à l'état des lieux de retour, puis acceptation tacite |
| `RETURN_INSPECTION_DEADLINE_HOURS` | 48 | Délai après la fin de la location pour faire l'état des lieux de retour, puis caution rendue |

## Notifications

Dans l'application et par e-mail, jamais par SMS (sauf le code de signature) : état des lieux à signer,
différence signalée, location démarrée et versement en route, véhicule non remis, état des lieux de retour à
examiner, rappel 24 h avant l'acceptation tacite, retenue acceptée ou contestée, caution rendue, rappel au
loueur 24 h avant la clôture automatique.

## Tâches

| Tâche | Contenu |
| --- | --- |
| 7.0 | Cas d'utilisation, décisions et réglages (ce document) |
| 7.1 | Modèle de données : contrats, états des lieux, photos, dégâts, retenues |
| 7.2 | Contrat côté API : génération figée, consultation, PDF |
| 7.3 | État des lieux de départ côté API : photos, relevés, signature (application ou code SMS), départ et versement, véhicule non remis |
| 7.4 | État des lieux de retour côté API : retenue, réponse, acceptation tacite, caution, clôture automatique |
| 7.5 | Écrans du contrat |
| 7.6 | Écrans de l'état des lieux de départ (loueur, chauffeur, locataire) |
| 7.7 | Écrans de l'état des lieux de retour et de la caution |
| 7.8 | Tests des critères d'acceptation, parcours dans le navigateur, documentation et clôture (v0.7.0) |
