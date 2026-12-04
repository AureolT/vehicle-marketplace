# Données personnelles

Copie des données, suppression du compte et durées de conservation (tâche 10.4). Le parcours est décrit
dans [`CU-DON-01`](cas-utilisation/CU-DON-01-mes-donnees.md). Les durées viennent de
[`MISE_EN_PRODUCTION.md`](MISE_EN_PRODUCTION.md#durées-de-conservation-proposées-à-valider-par-un-juriste) :
elles restent à valider par un juriste avant l'ouverture. Le code est dans `backend/src/personal-data`.

## API

| Méthode | Chemin | Rôle |
| --- | --- | --- |
| `GET` | `/api/v1/users/me/data` | Dernière copie demandée ; suppression possible ou non, ce qui bloque, mot de passe ou code |
| `POST` | `/api/v1/users/me/data/exports` | Demander une copie (202). 409 si une copie est en préparation, 429 si une a été demandée il y a moins de 24 heures |
| `GET` | `/api/v1/users/me/data/exports/{id}/link` | Lien signé vers l'archive, valable 10 minutes. 404 si expirée ou d'un autre compte |
| `POST` | `/api/v1/users/me/data/deletion/request-code` | Code par e-mail, pour un compte Google sans mot de passe |
| `POST` | `/api/v1/users/me/data/deletion` | Supprimer son compte : `{ password }` ou `{ code }`. Efface le cookie de session |
| `POST` | `/api/v1/admin/users/{id}/data-export` | Opératrice : copie pour une demande reçue hors de l'application |
| `POST` | `/api/v1/admin/users/{id}/deletion` | Opératrice : suppression à la demande de la personne, avec un motif |
| `POST` | `/api/v1/admin/users/{id}/deletion/cancel` | Opératrice : annuler une suppression tant que l'effacement n'a pas eu lieu |

## Écrans (tâche 10.6)

- **« Mes données »** (`/compte/profil/donnees`, lien depuis le profil) : demander une copie, la voir en
  préparation, la télécharger tant qu'elle est disponible ; ce que la suppression efface et garde ; ce qui
  la bloque, ou la confirmation par mot de passe (ou code e-mail pour un compte Google). Après la
  suppression, retour à l'accueil.
- **Fiche d'un compte** dans l'administration : « Préparer une copie des données », « Supprimer à sa
  demande » (motif) et « Annuler la suppression » tant que l'effacement n'a pas eu lieu.
- **Politique de confidentialité** (`/confidentialite`) : données, finalités, prestataires, durées,
  droits, cookies. Texte de travail à faire relire par un juriste.

## Copie des données

- Préparée par la file des travaux (`data-export`), puis rangée dans le stockage privé
  (`exports/<compte>/<copie>/dohoun-mes-donnees.zip`). Une notification et un e-mail
  (`DATA_EXPORT_READY`) préviennent quand elle est prête ; elle est effacée au bout de 7 jours.
- Archive ZIP produite par `zip.ts`, sans dépendance externe :
  - `LISEZMOI.txt` ;
  - `donnees.json`, lisible, en français : profil, comptes Google liés, connexions des 90 derniers jours,
    vérifications, agences, véhicules, réservations (avec les états des lieux), missions de chauffeur,
    paiements, virements, comptes de versement, avis écrits et reçus, signalements, litiges et leurs
    messages, notifications, e-mails coupés ;
  - `fichiers/` : pièces d'identité et documents envoyés, photos de ses véhicules, photos d'états des lieux
    qu'il a prises, pièces jointes de ses messages de litige ;
  - `contrats/` : PDF des contrats de ses réservations payées.
- Seules ses données : l'autre partie apparaît en prénom et initiale, comme dans l'application. Les
  réservations d'une agence appartiennent à l'agence et n'y figurent pas, sauf ses missions de chauffeur.
- Une copie bloquée plus de 30 minutes (redémarrage) est relancée par la purge de la nuit.
- L'archive est préparée en mémoire : suffisant pour la bêta. À passer en envoi par morceaux si des
  comptes dépassent quelques centaines de Mo.

## Suppression du compte

**Ce qui bloque** (409, code `ACCOUNT_DELETION_BLOCKED`, la liste dans le message et dans `GET /users/me/data`) :

| Code | Situation |
| --- | --- |
| `BOOKINGS` | Réservation acceptée, confirmée ou en cours, comme locataire ou comme loueur |
| `MISSIONS` | Mission de chauffeur confirmée ou en cours |
| `DISPUTES` | Litige ouvert ou en analyse |
| `TRANSFERS` | Remboursement ou versement pas encore reçu |
| `DEBT` | Dette envers Dohoun après un litige |
| `AGENCY_MEMBERS` | Titulaire d'une agence qui a d'autres membres |

Une agence dont le compte est le **seul membre** part avec lui : ses réservations, litiges, virements et
dettes comptent dans les blocages, et ses annonces sont archivées à la suppression.

**Confirmation** : le mot de passe (5 erreurs en 15 minutes au plus), ou un code envoyé par e-mail pour un
compte Google sans mot de passe (`OtpPurpose.ACCOUNT_DELETION`).

**Aussitôt** :

- le compte passe `DELETED` (`users.deletion_requested_at`) ;
- la connexion est refusée (403, code `ACCOUNT_DELETED`) et toutes les sessions sont fermées ;
- les annonces du particulier disparaissent de la recherche (filtre « propriétaire actif ») et celles de
  ses agences sans autre membre sont archivées ;
- les demandes reçues en attente sont refusées, celles envoyées sont retirées ;
- un e-mail confirme la demande (`ACCOUNT_DELETION_REQUESTED`).

L'opératrice peut annuler tant que l'effacement n'a pas eu lieu : le compte redevient actif et ses annonces
de particulier réapparaissent. Les annonces archivées d'une agence sont à republier. La suspension et la
réactivation (`PATCH /admin/users/{id}/status`) refusent un compte supprimé.

## Effacement (30 jours après la suppression)

La purge de la nuit efface les comptes supprimés depuis plus de 30 jours (`users.erased_at`).

| Effacé | Gardé |
| --- | --- |
| Nom (remplacé par « Ancien membre »), e-mail (remplacé par une adresse non routable), téléphone, mot de passe | Le compte anonymisé, pour rattacher les pièces comptables |
| Pièces d'identité, selfie, permis, documents de ses véhicules (fichiers et dossiers) | Réservations, paiements, virements, mouvements : **10 ans** |
| Photos de ses véhicules (archivés) | Contrats, **tels quels** (voir ci-dessous) |
| Sessions, comptes Google liés, rôles, appartenance aux agences, notifications, choix des e-mails, codes envoyés, invitations d'agence reçues | Avis et messages de litige, signés « Ancien membre » |
| Copies des données | Documents d'une agence (RCCM, IFU), qui appartiennent à l'agence |
| Message joint à ses demandes de réservation ; adresse IP et navigateur dans le journal d'audit ; e-mail et téléphone cités par le journal | Journal d'audit, avec l'identifiant seul |

- **Numéros dans les pièces comptables** (paiements, virements, comptes de versement) : masqués en gardant
  l'indicatif et les 2 derniers chiffres (`+229••••••••42`). Les contraintes de la base acceptent ce
  format en plus de l'E.164.
- **Contrats** : non modifiés. Un contrat est figé avec son empreinte SHA-256 ; il prouve l'accord des deux
  parties et sert en cas de litige ou de contrôle. Il garde donc les noms et numéros au moment de la
  location pendant les 10 ans de conservation des pièces comptables. Point à faire confirmer par le juriste.
- L'adresse e-mail et le numéro redeviennent libres pour un nouveau compte.
- L'effacement retire les fichiers du stockage ; ils disparaissent de la copie des fichiers après 30 jours
  et des sauvegardes de la base à leur rotation, 12 mois au plus ([`SAUVEGARDES.md`](SAUVEGARDES.md)).

## Purges de conservation

Chaque nuit à 3 h 30 (heure du Bénin), travail `retention` de la file des travaux (`RetentionService`) :

| Donnée | Règle |
| --- | --- |
| Copies des données | Effacées 7 jours après leur préparation |
| Comptes supprimés | Effacés 30 jours après la demande |
| Photos des états des lieux | 1 an après la fin ou l'annulation de la location, et 1 an après la décision ou le retrait d'un litige ; jamais pendant un litige ouvert |
| Messages et pièces d'un litige | 1 an après la décision ou le retrait ; la décision et ses montants restent |
| Pièces d'identité et permis refusés | 30 jours après le refus ; fichiers envoyés mais jamais rattachés à un dossier : 30 jours après l'envoi |
| Journal d'audit | 1 an, sauf les entrées liées à de l'argent (paiements, virements, réservations, contrats, litiges, comptes de versement), gardées avec les pièces comptables |

Chaque purge est inscrite au journal (`retention.purged`, avec les nombres effacés).

## Journal d'audit

`data.export.requested`, `data.export.ready`, `data.export.downloaded`, `account.deletion.requested`,
`admin.user.data_export.requested`, `admin.user.deletion.requested` (avec le motif),
`admin.user.deletion.cancelled`, `account.erased`, `retention.purged`. Aucune donnée personnelle dans ces
entrées.
