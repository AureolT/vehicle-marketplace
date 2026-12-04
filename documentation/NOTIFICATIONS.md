# Notifications

Les personnes sont prévenues par des canaux **gratuits** : une notification dans l'application et un
e-mail. Le SMS reste réservé aux preuves fortes (codes de vérification), conformément aux règles de la
plateforme ; tout nouvel envoi de SMS doit être justifié et validé.

## Notifications dans l'application

Table `notifications` : destinataire, type, titre, message, lien vers la page du site concernée (chemin
relatif, commençant par `/`), date de lecture.

| Route | Rôle |
|---|---|
| `GET /api/v1/notifications` | Mes notifications, de la plus récente à la plus ancienne, avec le nombre de non lues |
| `POST /api/v1/notifications/{id}/read` | Marquer une notification comme lue (404 pour celle d'un autre compte) |
| `POST /api/v1/notifications/read-all` | Tout marquer comme lu |

Sur le site, l'onglet **Notifications** de l'espace compte est visible par tous les comptes, avec le
nombre de notifications non lues. La page liste les notifications (non lues en évidence), avec un lien
« Voir » vers la page concernée qui marque la notification comme lue, et « Tout marquer comme lu ».

## E-mails : file d'envoi (BullMQ)

L'e-mail n'est pas envoyé pendant l'action qui le déclenche : il est placé dans la file
`notification-emails` (Redis), traitée par l'API elle-même.

- **Une panne du fournisseur d'e-mails ne bloque ni n'annule l'action** (par exemple la décision d'un
  administrateur). L'envoi est retenté 6 fois, avec un délai qui double à chaque essai (30 s, 1 min,
  2 min…).
- **Un seul e-mail par notification**, même si l'envoi est planifié plusieurs fois.
- **Cohérence** : la notification est enregistrée dans la même transaction que l'action. Si l'action
  échoue, il n'y a ni notification ni e-mail ; l'e-mail n'est planifié qu'une fois l'action validée.
- L'e-mail est **mis en forme au moment de l'envoi** (HTML aux styles en ligne, avec sa version texte) :
  le titre, « Bonjour {prénom} », le message, un bouton « Ouvrir sur Dohoun » vers la page concernée
  (`FRONTEND_URL`), et pour les familles facultatives un lien de désinscription (et l'en-tête
  `List-Unsubscribe`). Un choix d'e-mail fait entre la notification et l'envoi est respecté.

La même file servira aux autres envois différés (rappels de réservation, versements, SMS). Les contrôles
périodiques passent eux aussi par BullMQ (tâche planifiée `vehicle-expiries`, voir [`VEHICULES.md`](VEHICULES.md) ;
file `booking-expirations`, voir [`RESERVATIONS.md`](RESERVATIONS.md)).

## Notifications existantes

| Événement | Destinataire | Titre |
|---|---|---|
| Pièce d'identité ou permis validé | La personne | « Pièce d'identité vérifiée », « Permis de conduire vérifié » |
| Pièce refusée | La personne | « Pièce d'identité refusée », « Permis de conduire refusé » (avec le motif et le message de l'administrateur) |
| Dossier d'agence validé ou refusé | Le titulaire qui l'a envoyé | « Agence vérifiée », « Dossier de l'agence refusé » |
| Documents d'un véhicule validés ou refusés | La personne qui les a envoyés | « Annonce publiée », « Annonce à compléter » (avec le motif) |
| Renouvellement des documents validé ou refusé | La personne qui les a envoyés | « Documents mis à jour », « Annonce de nouveau en ligne », « Documents à corriger » |
| Assurance ou visite technique expirant dans 30 jours | Propriétaire, ou titulaire et gérants de l'agence | « L'assurance de votre … expire bientôt » (une fois par document) |
| Annonce suspendue à l'échéance d'un document | Propriétaire, ou titulaire et gérants de l'agence | « Annonce suspendue » |
| Nouvelle demande de réservation | Propriétaire, ou titulaire et gérants de l'agence | « Nouvelle demande de réservation » (locataire en prénom et initiale, dates, heure limite de réponse) |
| Demande acceptée | Le locataire | « Demande acceptée » (heure limite de paiement) |
| Demande refusée, à la main ou parce qu'une autre demande a été acceptée sur ces dates | Le locataire | « Demande refusée » (motif ; commentaire du propriétaire sauf pour « profil du locataire non adapté ») |
| Demande sans réponse dans le délai | Le locataire, et le propriétaire ou le titulaire et les gérants | « Demande expirée » |
| Réservation acceptée non payée dans le délai | Le locataire, et le propriétaire ou le titulaire et les gérants | « Réservation expirée » (dates libérées) |
| Annulation par le locataire | Le propriétaire, ou le titulaire et les gérants ; le locataire (confirmation) | « Demande retirée » ou « Réservation annulée » (part versée en cas d’annulation tardive) ; « Annulation confirmée » (montant remboursé) |
| Annulation par le propriétaire ou l’agence | Le locataire ; les autres gérants | « Réservation annulée par le loueur » (motif, remboursement total) ; « Réservation annulée » |
| Chauffeur affecté, changé ou retiré | Le chauffeur | « Nouvelle mission » (véhicule, locataire, lieu de remise) ; « Mission retirée » |
| Réservation annulée ou expirée avec un chauffeur affecté | Le chauffeur | « Mission annulée » |
| Chauffeur parti ou retiré de l’agence avec des missions à venir | Titulaire et gérants | « Chauffeur à remplacer » (références des missions) |
| Paiement réussi | Le locataire ; le propriétaire, ou le titulaire et les gérants | « Réservation confirmée » (lien vers le contrat) ; « Réservation payée » (montant net qui sera versé) |
| Paiement arrivé trop tard ou en double | Le locataire | « Paiement remboursé » |
| Remboursement ou versement parti | Le locataire ; le propriétaire ou le titulaire de l’agence | « Remboursement envoyé » ; « Versement envoyé » |
| Remboursement ou versement refusé, ou versement sans compte | Le bénéficiaire | « Remboursement à corriger » ; « Versement à corriger », « En attente de votre compte de versement » |
| Compte de versement ajouté ou changé | Le propriétaire ou le titulaire de l’agence | « Compte de versement ajouté », « Compte de versement modifié » |
| État des lieux envoyé, rouvert ou contesté | Le locataire ; le loueur | « État des lieux de départ à signer », « État des lieux … en correction » ; « Différence signalée » |
| Départ signé | Le locataire ; le loueur | « Bonne route ! » ; « Location démarrée » (versement en route) |
| Véhicule déclaré non remis | Le loueur ; le locataire | Annulation par le loueur, remboursement total |
| État des lieux de retour envoyé, rappels | Le locataire ; le loueur | « État des lieux de retour à examiner » (et rappel 24 h avant l’acceptation tacite) ; « État des lieux de retour à faire » |
| Location terminée, retenue contestée | Les deux parties ; le loueur | « Location terminée », « Contestation enregistrée » ; « Retenue contestée » |
| Copie des données prête | Le compte | « Copie de vos données prête » (lien vers « Mes données », date d'expiration) |
| Compte supprimé, suppression annulée par l'opératrice | Le compte | « Suppression de votre compte » (date d'effacement, comment annuler) ; « Suppression annulée » |

Détail des notifications des paiements et des états des lieux dans [`PAIEMENTS.md`](PAIEMENTS.md) et
[`ETATS_DES_LIEUX.md`](ETATS_DES_LIEUX.md).

## Phase 8 : rappels, avis et choix des e-mails

Décidé le 3 décembre 2026 ([`AVIS.md`](AVIS.md), [CU-NOT-01](cas-utilisation/CU-NOT-01-rappels-preferences.md)).
Toujours **aucun SMS** en dehors des codes.

### Rappels de la réservation (tâche 8.4)

Dans l'application et par e-mail. Le balayage de la file `payments` (toutes les 2 minutes) cherche les
rappels dus (`BookingRemindersService`) ; chacun est décidé sous le verrou de la réservation et inscrit
dans `booking_reminders` (clé réservation et échéance) : **un seul envoi par échéance**, et aucun si la
réservation a changé de statut. Un rappel n'est envoyé que si l'étape qui ouvre l'échéance est arrivée
avant son heure (demande envoyée, acceptation, paiement, départ) : une réservation payée après 18 h la
veille n'a pas de rappel de départ.

| Échéance | Statut | Heure | Destinataires | Titre |
|---|---|---|---|---|
| Réponse | Demande en attente | 6 h avant l'expiration | Propriétaire, ou titulaire et gérants | « Demande en attente : plus que 6 h pour répondre » |
| Paiement | Acceptée | 3 h avant la fin du délai | Locataire | « Paiement attendu avant 18:00 » |
| Départ | Payée | Veille, 18 h (Bénin) | Locataire ; propriétaire, ou titulaire et gérants (avec « Aucun chauffeur affecté » s'il en faut un) ; chauffeur affecté | « Votre location commence demain » ; « Remise du véhicule demain » |
| Retour | En cours | Dernier jour, 8 h | Locataire ; propriétaire, ou titulaire et gérants | « Dernier jour de location » |

Les délais sont des réglages (`BOOKING_RESPONSE_REMINDER_HOURS`, `PAYMENT_REMINDER_HOURS`,
`DEPARTURE_REMINDER_HOUR`, `RETURN_REMINDER_HOUR`, voir [`AVIS.md`](AVIS.md#réglages)). Les rappels d'avis
(7e jour) sont décrits dans [`AVIS.md`](AVIS.md).

### Familles d'e-mails et désinscription

Chaque type de notification appartient à une famille (`email-families.ts`). Seules deux se coupent ; la
notification dans l'application est enregistrée dans tous les cas.

| Famille | Contenu | Se coupe |
|---|---|---|
| `ACCOUNT` Compte et sécurité | Vérifications, documents et annonces | Non |
| `BOOKINGS` Réservations | Demandes, réponses, annulations, missions | Non |
| `PAYMENTS` Paiements | Paiements, remboursements, versements, compte de versement | Non |
| `INSPECTIONS` États des lieux | Départ, retour, caution, fin de location, et leurs rappels (acceptation tacite, retenue) | Non |
| `REMINDERS` Rappels | Réponse, paiement, départ, retour, avis à écrire | Oui |
| `REVIEWS` Avis | Invitation à noter une location, avis publiés | Oui |

| Route | Rôle |
|---|---|
| `GET /api/v1/users/me/email-preferences` | Les familles, si elles se coupent et si elles sont envoyées |
| `PUT /api/v1/users/me/email-preferences/{family}` | `{ "enabled": false }` coupe, `true` rétablit ; 400 pour une famille toujours envoyée |
| `GET /api/v1/email-preferences/unsubscribe?token=` | Public : famille d'un lien et son état, sans rien changer |
| `POST /api/v1/email-preferences/unsubscribe` | Public : `{ token }` coupe la famille du lien, `{ token, enabled: true }` la rétablit ; 400 « Lien invalide. » |

**Lien de désinscription** : `{FRONTEND_URL}/desinscription?jeton={compte}.{famille}.{signature}`, propre au
compte et à la famille, sans adresse ni nom. La signature est un HMAC-SHA256 dont la clé est dérivée de
`OTP_SECRET` avec une étiquette propre à cet usage : un jeton ne vaut que pour se désinscrire, et changer
de secret invalide les anciens liens. **Journal d'audit** : `email.preference.changed` (famille, activée ou
non, `account` ou `link` ; sans auteur pour un lien).

## Fournisseurs (e-mails et SMS)

Choisis à la tâche 10.2 ([`MISE_EN_PRODUCTION.md`](MISE_EN_PRODUCTION.md)). Les codes d'accès vont dans
`api.env` sur le serveur, jamais dans le dépôt. Un envoi refusé ou sans réponse (10 secondes) renvoie 503
« Réessayez dans quelques minutes » pour un code ; un e-mail de notification est retenté par sa file. Les
journaux ne gardent que l'adresse ou le numéro masqués, jamais le contenu ni le code.

### E-mails : Brevo

| Variable | Rôle |
| --- | --- |
| `EMAIL_PROVIDER=brevo` | Active Brevo |
| `BREVO_API_KEY` | Clé d'API (Brevo, « SMTP & API », clés d'API) |
| `EMAIL_FROM_ADDRESS` | Expéditeur, d'un domaine authentifié : `notifications@<domaine>` |
| `EMAIL_FROM_NAME` | Nom affiché, « Dohoun » par défaut |
| `EMAIL_REPLY_TO` | Facultatif : adresse qui reçoit les réponses (contact) |

Envoi par `POST https://api.brevo.com/v3/smtp/email` (en-tête `api-key`) : texte, HTML et l'en-tête
`List-Unsubscribe` des e-mails désactivables. La documentation de Brevo dit refuser les en-têtes standard :
l'e-mail d'essai ci-dessous vérifie que celui-ci passe ; sinon le lien de désinscription reste dans le corps.

**Authentification du domaine** (Brevo, « Expéditeurs, domaines et IP dédiées » → ajouter le domaine) :
Brevo donne les enregistrements DNS à créer chez le registraire :

| Enregistrement | Rôle |
| --- | --- |
| Code Brevo (TXT) | Prouve que le domaine vous appartient |
| DKIM (TXT ou CNAME) | Signe les e-mails : un message modifié en route est rejeté |
| SPF (TXT `v=spf1 include:spf.brevo.com ~all`, ou ajouté à l'existant) | Autorise Brevo à envoyer pour le domaine |
| DMARC (TXT sur `_dmarc.<domaine>`) | Politique pour les e-mails non authentifiés : d'abord `v=DMARC1; p=none; rua=mailto:dmarc@<domaine>`, puis `p=quarantine` après deux semaines de rapports propres |

Copier les valeurs exactes affichées par Brevo, qui font foi. Les rebonds définitifs se lisent dans Brevo
(« Transactionnel », journaux) ; un webhook vers l'API viendra avec la surveillance (tâche 10.7).

### SMS : BulkGate

Comparaison faite le 4 décembre 2026 sur les pages publiques :

| | BulkGate | SMS.to | CommPeak |
| --- | --- | --- | --- |
| Prix vers le Bénin | Publié par opérateur : 0,0149 € HT avec un expéditeur enregistré (MTN, Moov) ; 0,145 à 0,172 € sans | Non publié (liste sur formulaire) | Non publié (devis) |
| Enregistrement de l'expéditeur | Par le support, accord de l'opérateur en 4 semaines environ | « Examiné avec vous », sans délai annoncé | Par le chargé de compte |
| Ouverture du compte | En ligne, crédit prépayé, sans minimum | En ligne, essai gratuit | En ligne, puis commercial |
| API et accusés de réception | Documentés, serveur de secours, webhook | Envoi documenté, réponses non documentées | Documentés, jetons en deux temps |

BulkGate est retenu : seul prix public par opérateur, démarche d'enregistrement décrite, prépayé sans
engagement. L'interface `SmsSender` permet d'en changer sans toucher au reste.

| Variable | Rôle |
| --- | --- |
| `SMS_PROVIDER=bulkgate` | Active BulkGate |
| `BULKGATE_APPLICATION_ID`, `BULKGATE_APPLICATION_TOKEN` | Application créée dans le portail (« Modules & APIs ») |
| `SMS_SENDER_ID` | Expéditeur enregistré, « Dohoun » (11 caractères au plus, sans accent). Absent : numéro système de BulkGate |

Envoi par `POST https://portal.bulkgate.com/api/1.0/simple/transactional` ; sans réponse ou sur une erreur
5xx, la même requête part vers `backup1.bulkgate.com`, comme le demande BulkGate. La vérification des
doublons (même texte au même numéro pendant 5 minutes) empêche un double envoi. Le texte est ramené à
l'alphabet GSM (« » → ", ê → e…) : 160 caractères par SMS au lieu de 70 en Unicode.

**À faire au plus tôt** : demander l'enregistrement de l'expéditeur « Dohoun » au support de BulkGate
(objet « Sender ID registration » : raison sociale, adresse, identifiants de l'entreprise, site, trafic
transactionnel et codes, exemples de messages, volume mensuel). Sans accord, MTN refuse ou dévie les
messages. **À confirmer avec BulkGate** : la livraison vers **Celtiis**, absent de leur grille du Bénin
(MTN, Moov, BBCom, Sonatel), alors que des locataires y ont leur numéro.

### Vérifier les fournisseurs

Depuis le serveur, une fois `api.env` rempli :

```bash
docker compose exec api node dist/cli/send-test-message.js --email vous@exemple.bj --phone "01 97 00 00 00"
```

L'e-mail d'essai a la mise en forme et l'en-tête de désinscription d'un rappel. Dans la messagerie, « Afficher
l'original » doit montrer `SPF: PASS`, `DKIM: PASS` et `DMARC: PASS`.
