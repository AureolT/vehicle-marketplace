# MASTER CHECKLIST

Dernière mise à jour : tâche 1.7

## PHASE 0 — INITIALISATION

### Gestion de projet
- [x] 0.0 Vérifier l'environnement de développement (Git, Node, pnpm, Docker)
- [x] 0.1 Créer la structure de dossiers et initialiser Git
- [x] 0.2 Créer README, .gitignore, .gitattributes, .editorconfig, ROADMAP, MASTER_CHECKLIST
- [x] 0.2 Premier commit et création de la branche develop
- [x] 0.2b Créer le dépôt GitHub et pousser main + develop

### DevOps
- [x] 0.3 docker-compose : PostgreSQL, Redis, RustFS (remplace MinIO)
- [x] 0.3 Fichiers .env.example
- [x] 0.7 Pipeline GitHub Actions (lint, types, format, tests, build, e2e, export OpenAPI)
- [x] 0.7 Protection de la branche main — garde-fou local (protection serveur impossible en GitHub Free sur dépôt privé)

### Backend
- [x] 0.4 Initialiser NestJS + TypeScript
- [x] 0.4 Configurer PostgreSQL + Prisma
- [x] 0.4 Valider les variables d'environnement au démarrage
- [x] 0.4 Endpoint GET /api/v1/health + tests
- [x] 0.4b Documentation Swagger (OpenAPI 3) + test garde-fou des routes

### Frontend
- [x] 0.5 Initialiser Next.js + TypeScript
- [x] 0.5 Configurer Tailwind CSS, ESLint, Prettier
- [x] 0.5 Configurer le routage et une page d'accueil temporaire
- [x] 0.5 Configurer les tests (Vitest + Testing Library + happy-dom)

### Designer
- [x] 0.6 Définir l'identité visuelle (nom Dohoun, couleurs, typographies)
- [x] 0.6 Configurer l'espace Figma (fichier Design System + tableau FigJam)
- [x] 0.6 Créer le design system initial (couleurs, typographie, boutons, champs) — dans le code, source de vérité
- [x] 0.6 Définir les personas et les parcours principaux
- [x] Maquettes des écrans des phases 4 à 9 dans le code (`/maquettes`, développement uniquement)
- [x] Règles métier validées depuis les maquettes : `documentation/RESERVATIONS.md` et `PAIEMENTS.md` (PR #44)
- [x] Maquettes restantes (PR #48) : attente et échec du paiement, demande refusée, annulation, états des lieux de retour, propriétaire particulier, équipe d'agence, avis signalés, versements en échec, réglages, états vides, aide, conditions
- [x] Décidé avant la phase 5 : en cas d'annulation par le locataire moins de 48 h avant le départ, les 50 % retenus vont au propriétaire ou à l'agence, moins la commission de 10 % (PR #53)

### Clôture de la phase 0
- [x] 0.8 Tous les critères de validation remplis
- [x] 0.8 Fusion develop → main et tag v0.0.1 (Release GitHub publiée)

## PHASE 1 — COMPTES & AUTHENTIFICATION

Décisions : identifiant = téléphone (E.164, vérifié par SMS), e-mail facultatif ; connexion par mot de passe (argon2) ;
code SMS pour la vérification du numéro et la réinitialisation ; sessions opaques en base + cookie httpOnly ;
fournisseur SMS réel choisi avant la mise en ligne (fournisseur de développement en attendant).
Connexion avec Google (OpenID Connect) validée ; Apple reporté (application iPhone ou demande de la diaspora).
Révision du 2026-11-26 (tâche 1.6) : inscription classique en un formulaire (prénom, nom, e-mail obligatoire,
téléphone, mot de passe), connexion par e-mail ou numéro ; vérification du numéro par SMS depuis le compte,
exigée pour les invitations d'agence et, plus tard, pour réserver ou publier ; vérification de l'e-mail par lien
quand un service d'e-mails sera branché.

### Backend
- [x] 1.1 Modèle de données (utilisateurs, rôles, sessions, codes SMS, audit) + première migration
- [x] 1.1 Format d'erreur commun et validation des entrées (Zod)
- [x] 1.2 Envoi de SMS (interface + fournisseur de développement) et codes de vérification
- [x] 1.2 Limitation des abus (Redis)
- [x] 1.3 Inscription, connexion, déconnexion, mot de passe oublié, `GET /me` (mot de passe facultatif, table des identités externes)
- [x] 1.3b Connexion avec Google (OpenID Connect), puis vérification du téléphone
- [x] 1.4 Rôles et autorisations, profil, compte administrateur initial
- [x] 1.5 Comptes Agence (création, gestionnaires)

### Frontend
- [x] 1.6 Client d'API typé depuis `openapi.json` (relais `/api` par Next.js, synchronisation vérifiée en CI)
- [x] 1.6 Écrans inscription, connexion, Google, mot de passe oublié, compte avec vérification du numéro
- [x] 1.6 Écrans profil (modification, mot de passe, devenir propriétaire), agences et invitations
- [x] 1.6b Rôles d'agence Titulaire / Gérant (`STAFF` supprimé), transfert de titularité, règles de versement documentées
- [x] 1.6c Messages de confirmation (inscription, connexion, déconnexion)
- [x] 1.6d Inscription par e-mail (code par e-mail), numéro demandé quand il sert, champ téléphone avec indicatif, question « Que souhaitez-vous faire ? », menu et badges selon les rôles
  - [x] Menu et badges selon les rôles, liens discrets, page de création d’agence
  - [x] Champ téléphone avec indicatif (+229), chiffres uniquement ; e-mail validé à la sortie du champ ; retour sur la page demandée après Google ; notifications en haut
  - [x] Inscription par e-mail (code par e-mail exigé avant toute session), mot de passe oublié par e-mail ou SMS, changement d’e-mail par code, numéro demandé quand il sert
  - [x] Question « Que souhaitez-vous faire ? » après une inscription directe (retour direct sur la page d’origine sinon)
- [ ] Plus tard : exiger un numéro vérifié pour réserver (phase réservations) et publier (phase véhicules)
- [ ] Plus tard : vérification de l'e-mail par lien et rattachement de Google depuis le compte

### QA
- [x] 1.7 Tests de bout en bout (Playwright) et revue de sécurité
  - [x] Tests de bout en bout dans un navigateur (Playwright, 6 parcours, job CI)
  - [x] Revue de sécurité de la phase 1 (documentation/SECURITE.md) : plafonds par compte, en-têtes HTTP

### Clôture de la phase 1
- [ ] 1.8 Fusion develop → main et tag v0.1.0

## PHASE 2 — VÉRIFICATION (KYC)

Décisions : selfie vérifié manuellement par un administrateur (service automatique plus tard) ; pièces
acceptées : carte d'identité ou CIP, passeport ; permis béninois ou international ; identité et permis
exigés à la première réservation, identité avant de publier un véhicule, dossier complet avant la
publication pour une agence ; pièces conservées tant que le compte existe, supprimées un an après sa
fermeture ou à la demande (à valider juridiquement, APDP).

- [x] 2.1 Stockage des fichiers privés (S3 / RustFS), contrôle du contenu, lien de lecture temporaire
- [x] 2.2 Données de vérification (dossiers, pièces, statuts, motifs, audit)
- [x] 2.3 Vérification d'une personne (pièce d'identité, selfie, permis)
- [x] 2.4 Vérification d'une agence (RCCM, IFU, pièce du titulaire)
- [x] 2.5 Espace administrateur (file des dossiers, validation, refus motivé)
- [x] 2.6 Écrans du site (envoi depuis le téléphone, statut, badges)
- [x] 2.7 Notification des décisions, tests, documentation (version v0.2.0 à publier avec l’accord pour `main`)

## PHASE 3 — VÉHICULES

Décisions : publication par un propriétaire à l'identité vérifiée ou par une agence vérifiée (titulaire ou
gérant), un véhicule appartient à une personne ou à une agence ; voitures et utilitaires d'abord (citadine,
berline, SUV, 4×4, pick-up, minibus, utilitaire), motos plus tard ; ville et quartier publics, adresse
donnée à la réservation ; immatriculation privée (administration, puis locataire d'une réservation
confirmée) ; prix par jour en FCFA entiers, réductions semaine (7 jours) et mois (28 jours) facultatives,
caution saisie (gestion décidée en phase 6), kilométrage illimité par défaut ou plafond par jour, sans
chauffeur, avec chauffeur ou les deux avec supplément par jour, carburant à la charge du locataire ;
4 à 15 photos publiques réduites dans le navigateur, avant, arrière, côté et intérieur obligatoires ;
carte grise, assurance et visite technique (avec dates d'expiration) privées et vérifiées par
l'administration, procuration si la carte grise est à un autre nom ; annonce brouillon → en vérification →
publiée → suspendue ou archivée, nouvel examen seulement si l'immatriculation ou un document change ;
suspension automatique à l'expiration de l'assurance ou de la visite technique, rappel 30 jours avant.

- [x] 3.1 Données des véhicules (caractéristiques, tarifs, propriétaire ou agence, statuts)
- [x] 3.2 Photos publiques des annonces
- [x] 3.3 API des annonces (propriétaire et agence)
- [x] 3.4 Documents du véhicule et leur examen par l'administration
- [x] 3.5 Écrans de création et de modification d'une annonce
- [x] 3.6 Échéances : rappel et suspension automatique
- [x] 3.7 Tests, documentation et clôture (version v0.3.0 à publier avec l’accord pour `main`)

## PHASE 4 — DISPONIBILITÉS ET RECHERCHE

Décisions : villes paramétrables par pays (Bénin : Cotonou, Porto-Novo, Abomey-Calavi, Parakou, Ouidah,
Bohicon, Natitingou, Lokossa, Djougou, Kandi), choisies dans une liste pour les annonces, quartier libre ;
location à la journée ; indisponibilités saisies par le propriétaire ou l'agence, sans chevauchement (garanti
par la base), puis réservations en phase 5 ; durée minimale et maximale par annonce (1 et 30 jours par
défaut) et préavis ; recherche publique sans compte (ville obligatoire, dates, catégorie, boîte, places,
chauffeur, budget par jour), annonces publiées et libres sur les dates, prix total des dates affiché, tri par
prix ou nouveauté, 20 résultats par page, recherche dans PostgreSQL ; fiche publique (photos,
caractéristiques, tarifs, propriétaire en prénom + initiale ou nom de l'agence avec badge de vérification,
calendrier, réservation en phase 5, jamais de plaque), rendue côté serveur ; miniatures des photos créées
dans le navigateur à l'envoi pour économiser les données.

- [x] 4.1 Villes paramétrables et annonces rattachées à une ville
- [x] 4.2 Calendrier : indisponibilités, durées de location, préavis
- [x] 4.3 Miniatures des photos
- [x] 4.4 API de recherche publique et de fiche d'annonce
- [x] 4.5 Écran du calendrier pour le propriétaire et l'agence
- [x] 4.6 Écrans publics : accueil, recherche, résultats, fiche d'annonce
- [x] 4.7 Tests, performances sur mobile, documentation et clôture (version v0.4.0 à publier avec l’accord pour `main`)

## PHASE 5 — RÉSERVATIONS

Décisions (30 novembre 2026, détail dans `documentation/RESERVATIONS.md` et les cas d'utilisation CU-RES-01 à
03) : demande sans paiement, réponse sous 24 h, dates bloquées à l'acceptation seulement (demandes qui
chevauchent refusées automatiquement), paiement sous 12 h après l'accord ; la phase s'arrête au statut
« acceptée », le paiement est branché en phase 6 ; prix figé à la demande et calculé par le serveur ;
identité, numéro et permis (si le locataire conduit) vérifiés avant d'envoyer une demande ; 5 demandes en
attente au plus ; départ = 00 h 00 heure du Bénin le premier jour ; annulation par le propriétaire avec motif,
remboursement total, sans pénalité ; rôle Chauffeur créé avec ce module.

- [x] 5.0 Cas d'utilisation CU-RES-01 (demande), CU-RES-02 (réponse), CU-RES-03 (annulation et expiration), statuts
- [x] 5.1 Modèle de données des réservations (prix figé, historique, dates bloquées garanties par la base)
- [x] 5.2 Demande de réservation côté API (conditions de vérification, prix figé, disponibilité sur la fiche)
- [x] 5.3 Réponse du propriétaire ou de l'agence côté API (accepter, refuser, demandes reçues)
- [x] 5.4 Expirations automatiques (24 h, 12 h), idempotentes, file BullMQ et balayage
- [x] 5.5 Annulation par le locataire ou le propriétaire et calcul des montants (API)
- [x] 5.6 Rôle Chauffeur : invitation, affectation, missions (API, CU-AG-02)
- [x] 5.7 Écrans du locataire : réserver, mes réservations, annuler
- [x] 5.8 Écrans du propriétaire et de l'agence : demandes, réponse, calendrier, missions
- [x] 5.9 Tests des critères d'acceptation, parcours dans le navigateur, documentation et clôture (v0.5.0)

## PHASE 6 — PAIEMENTS

Décisions (2 décembre 2026, détail dans `documentation/PAIEMENTS.md` et les cas d'utilisation CU-PAI-01 à
04) : agrégateur FeexPay (MTN, Moov, Celtiis et carte) derrière une interface, avec un fournisseur de
développement ; paiement de la totalité (prix et caution) avant le délai de 12 h, un paiement lancé avant le
délai a 15 minutes pour aboutir ; résultat toujours redemandé à l'agrégateur ; remboursements et versements
par virement Mobile Money (FeexPay n'a pas d'opération de remboursement), file BullMQ, sans doublon ; qui paie
les frais (plateforme, locataire ou bénéficiaire), taux, plafonds et délais sont des **réglages** modifiables
sans code, figés sur chaque opération ; frais Mobile Money payés par la plateforme au lancement (frais de
carte ajoutés au locataire par FeexPay) ; carte activée après validation par FeexPay ; compte de versement
Mobile Money réservé au titulaire, changé avec un code SMS sur son numéro vérifié, versements retenus 24 h
après un changement ; versement au départ et restitution de la caution déclenchés en phase 7.

- [x] 6.0 Cas d'utilisation CU-PAI-01 (paiement), CU-PAI-02 (remboursement), CU-PAI-03 (versement), CU-PAI-04 (compte de versement), réglages
- [x] 6.1 Modèle de données : paiements, virements (remboursements et versements), comptes de versement, journal des mouvements
- [x] 6.2 Interface de l'agrégateur : fournisseur de développement, adaptateur FeexPay (environnement de test), webhook
- [x] 6.3 Paiement d'une réservation acceptée côté API (Mobile Money, carte, délai de paiement, paiement en trop)
- [x] 6.4 Remboursements et file des virements (envoi, vérification de l'état, nouveaux essais)
- [x] 6.5 Compte de versement (code SMS) et versements au bénéficiaire (solde négatif, attente de 24 h)
- [x] 6.6 Écrans du locataire : payer, attente, résultat, remboursement
- [x] 6.7 Écrans du propriétaire et de l'agence : compte de versement, mes versements
- [x] 6.8 Tests des critères d'acceptation, parcours dans le navigateur, documentation et clôture (v0.6.0)

## PHASE 7 — CONTRATS ET ÉTATS DES LIEUX

Décisions (3 décembre 2026, détail dans `documentation/ETATS_DES_LIEUX.md` et les cas d'utilisation CU-CON-01,
CU-EDL-01 et 02) : contrat produit par le serveur à partir d'un modèle versionné, figé au paiement avec son
empreinte, accepté par le loueur en acceptant la demande et par le locataire en payant ; état des lieux
rempli par le loueur, un gérant, le titulaire ou le chauffeur affecté, 8 photos horodatées par le serveur ;
le locataire signe dans son compte ou par un code SMS sur son numéro vérifié ; la signature des deux côtés
passe la réservation en cours et crée le versement ; véhicule non remis déclarable à midi le jour du départ
(remboursement total) ; retenue sur la caution au retour, acceptée ou contestée sous 48 h, acceptation
tacite ensuite, caution rendue d'office 48 h après la fin sans état des lieux ; aucune commission sur une
retenue ; délais en réglages.

- [x] 7.0 Cas d'utilisation CU-CON-01 (contrat), CU-EDL-01 (départ), CU-EDL-02 (retour et caution), réglages
- [x] 7.1 Modèle de données : contrats, états des lieux, photos, dégâts, retenues
- [x] 7.2 Contrat côté API : génération figée, consultation, PDF
- [x] 7.3 État des lieux de départ côté API : photos, relevés, signature (application ou code SMS), départ et versement, véhicule non remis
- [x] 7.4 État des lieux de retour côté API : retenue, réponse, acceptation tacite, caution, clôture automatique
- [x] 7.5 Écrans du contrat
- [x] 7.6 Écrans de l'état des lieux de départ (loueur, chauffeur, locataire)
- [x] 7.7 Écrans de l'état des lieux de retour et de la caution
- [x] 7.8 Tests des critères d'acceptation, parcours dans le navigateur, documentation et clôture (v0.7.0)

## PHASE 8 — AVIS ET NOTIFICATIONS

Décisions (3 décembre 2026, détail dans `documentation/AVIS.md` et les cas d'utilisation CU-AVI-01 à 03 et
CU-NOT-01) : avis croisés après une location terminée (départ signé), dans les 14 jours ; le locataire note le
loueur et le véhicule, le loueur (propriétaire, titulaire ou gérant) note le locataire ; publication à
l'aveugle (les deux ensemble, ou l'avis seul au bout de 14 jours) ; avis non modifiables ; avis sur les
loueurs publics (fiche de l'annonce, profil public), avis sur les locataires visibles de leurs seuls loueurs ;
moyenne dès 3 avis ; coordonnées et liens refusés dans un commentaire ; signalement, décision de l'opératrice
en phase 9 ; rappels de réponse, de paiement, de départ et de retour dans l'application et par e-mail,
jamais par SMS ; e-mails mis en forme ; familles « rappels » et « avis » désactivables, les autres non.

- [x] 8.0 Cas d'utilisation CU-AVI-01 (laisser un avis), CU-AVI-02 (consulter), CU-AVI-03 (signaler), CU-NOT-01 (rappels et choix des e-mails), réglages
- [x] 8.1 Modèle de données : avis, signalements, choix des e-mails
- [x] 8.2 Avis côté API : écriture, publication à l'aveugle, invitations et rappels, notes moyennes
- [x] 8.3 Profils publics et signalement côté API : profil du propriétaire et de l'agence, avis d'une annonce, avis sur un locataire
- [x] 8.4 Notifications côté API : rappels de la réservation, e-mails mis en forme, choix des e-mails et désinscription
- [x] 8.5 Écrans pour laisser un avis (locataire et loueur)
- [x] 8.6 Écrans des avis : fiche de l'annonce, profil public, avis sur le locataire, signalement
- [x] 8.7 Écrans des notifications : choix des e-mails, désinscription en un clic
- [x] 8.8 Tests des critères d'acceptation, parcours dans le navigateur, documentation et clôture (v0.8.0)

## PHASE 9 — ADMINISTRATION ET LITIGES

Décisions (3 décembre 2026, détail dans `documentation/ADMINISTRATION.md` et les cas d'utilisation CU-LIT-01
et 02, CU-ADM-01 à 04) : l'opératrice a le rôle `ADMIN`, chacune de ses actions est journalisée ; les parties
ouvrent un litige pendant la location et jusqu'à 7 jours après, le loueur signale un locataire absent ; une
retenue contestée ouvre un litige d'elle-même ; un litige à la fois par réservation, réponse sous 48 h,
décision visée sous 5 jours ; l'argent concerné attend la décision ; la décision partage la caution et peut
rembourser une part du prix (commission rendue sur cette part, versement réduit ou dette du loueur) ; pas
d'appel dans l'application ; avis signalés conservés, en partie masqués ou masqués, et rétablissables ;
virements à corriger et en attente de solde relancés sans changer leur destination ; paiements au montant
inattendu mis de côté et remboursés ; suspension d'un compte ou d'une annonce avec un motif ; villes gérées
depuis l'espace ; réglages en lecture seule ; journal d'audit consultable, jamais modifiable.

- [x] 9.0 Cas d'utilisation CU-LIT-01 (ouvrir et suivre un litige), CU-LIT-02 (trancher), CU-ADM-01 (tableau de bord), CU-ADM-02 (avis signalés), CU-ADM-03 (versements et paiements), CU-ADM-04 (comptes, annonces, villes, journal), réglages
- [x] 9.1 Modèle de données : litiges, messages et pièces, décisions ; motifs de suspension ; mouvements d'un remboursement décidé
- [x] 9.2 Litiges côté API : ouverture (dont la retenue contestée), échanges, argent bloqué, retrait, décision et ses virements
- [x] 9.3 Administration côté API : tableau de bord, avis signalés, versements et paiements à traiter (avec le contrôle du montant reçu), comptes, annonces, villes, réglages, journal d'audit
- [x] 9.4 Écrans des litiges pour les parties : ouvrir depuis la réservation, suivre et échanger
- [x] 9.5 Écrans de l'opératrice : tableau de bord, litiges et décision
- [x] 9.6 Écrans de l'opératrice : avis signalés, versements et paiements à traiter
- [x] 9.7 Écrans de l'opératrice : comptes, annonces, villes, réglages, journal d'audit
- [x] 9.8 Tests des critères d'acceptation, parcours dans le navigateur, documentation et clôture (v0.9.0)

## PHASE 10 — PRÉ-PRODUCTION

Décisions (4 décembre 2026, détail dans `documentation/MISE_EN_PRODUCTION.md` et les cas d'utilisation
CU-BETA-01 et CU-DON-01) : un VPS en France avec Docker Compose (adresse IP fixe pour FeexPay), Caddy pour
HTTPS et les limites de débit par visiteur, fichiers dans le stockage objet S3 de l'hébergeur ; recette sur
le même serveur depuis `develop`, production depuis un tag publié sur `main` avec accord ; e-mails par Brevo
(SPF, DKIM, DMARC), SMS par un agrégateur international comparé en 10.2, expéditeur « Dohoun » à faire
enregistrer au plus tôt ; politique de contenu stricte avec nonces ; copie des données et suppression du
compte, durées de conservation à valider par un juriste ; bêta fermée à Cotonou sur code d'invitation, pages
non indexées ; Sentry (UE), surveillance externe, sauvegardes chiffrées toutes les 6 heures et restauration
testée ; cibles de performance mesurées sur la recette.

- [ ] 10.0 Décisions, cas d'utilisation CU-BETA-01 (inscription sur invitation) et CU-DON-01 (copie des données et suppression du compte), plan
- [ ] 10.1 Images Docker de l'API et du site, pile de production (Caddy, PostgreSQL, Redis, stockage S3), migrations au démarrage, pile complète lancée en local
- [ ] 10.2 Fournisseurs réels : e-mails par Brevo, SMS par l'agrégateur retenu après comparaison, SPF, DKIM et DMARC ; tests sans envoi réel
- [ ] 10.3 Durcissement : politique de contenu, limites de débit au serveur frontal, proxy et cookies, secrets, revue des dépendances et des images
- [ ] 10.4 Données personnelles côté API : copie des données, suppression du compte (anonymisation), durées de conservation et purges planifiées
- [x] 10.5 Bêta fermée côté API : codes d'invitation, inscription par e-mail et par Google réservée aux invités, pages non indexées
- [x] 10.6 Écrans : code d'invitation à l'inscription, codes de l'opératrice, « Mes données », pages légales, bandeau bêta
- [x] 10.7 Surveillance et sauvegardes : journaux structurés, suivi des erreurs, surveillance externe, alertes, sauvegardes chiffrées et restauration testée
- [x] 10.8 Performances : tests de charge, budgets du site sur mobile, index et cache des pages publiques
- [ ] 10.9 Livraison et ouverture : déploiement continu de la recette, production sur tag, guide d'exploitation, ouverture de la bêta, clôture (v0.10.0)

## Journal des commits
| Tâche | Branche | Message |
|-------|---------|---------|
| 0.2 | main | chore(repo): initialize project structure and base configuration |
| 0.2b | develop | docs(project): update master checklist after GitHub setup |
| 0.3 | feature/devops-docker-compose | feat(devops): add docker-compose for postgres, redis and rustfs |
| 0.3 | develop | Merge pull request #1 (feature/devops-docker-compose → develop) |
| 0.3 | develop | docs(project): update master checklist after task 0.3 |
| 0.4 | feature/backend-nestjs-setup | feat(backend): bootstrap NestJS API with Prisma, validated config and health check |
| 0.4 | feature/backend-nestjs-setup | chore(repo): stop tracking local assistant files |
| 0.4 | develop | Merge pull request #2 (feature/backend-nestjs-setup → develop) |
| 0.4 | develop | docs(project): update checklist after task 0.4 |
| 0.4b | feature/backend-swagger | refactor: remove redundant comments |
| 0.4b | feature/backend-swagger | feat(backend): add Swagger documentation with OpenAPI guard test |
| 0.4b | develop | Merge pull request #3 (feature/backend-swagger → develop) |
| 0.4b | develop | docs(project): update checklist after Swagger task |
| 0.5 | feature/frontend-nextjs-setup | test(backend): raise e2e hook timeout |
| 0.5 | feature/frontend-nextjs-setup | chore: add shared typecheck and format scripts |
| 0.5 | feature/frontend-nextjs-setup | feat(frontend): set up Next.js app with Tailwind, ESLint, Prettier and Vitest |
| 0.5 | develop | Merge pull request #4 (feature/frontend-nextjs-setup → develop) |
| 0.5 | develop | docs(project): add delivery summary and update checklist after task 0.5 |
| 0.6 | feature/design-system | chore: rename project to Dohoun |
| 0.6 | feature/design-system | feat(design): add Dohoun identity, personas and user journeys |
| 0.6 | feature/design-system | test: run workspace tests sequentially and cap frontend workers |
| 0.6 | feature/design-system | feat(frontend): add design tokens and base components |
| 0.6 | develop | Merge pull request #5 (feature/design-system → develop) |
| 0.6 | develop | docs(project): update checklist and delivery summary after task 0.6 |
| 0.7 | feature/devops-ci | ci: add GitHub Actions pipeline |
| 0.7 | develop | Merge pull request #6 (feature/devops-ci → develop) |
| 0.7 | feature/devops-main-guard | chore: add local pre-push guard for main and develop |
| 0.7 | develop | Merge pull request #7 (feature/devops-main-guard → develop) |
| 0.7 | develop | docs(project): update checklist and delivery summary after task 0.7 |
| 0.8 | main | Merge pull request #8: release v0.0.1 (develop → main), tag v0.0.1 |
| 1.0 | develop | docs(project): close phase 0 after v0.0.1 release |
| 1.0 | develop | docs(project): plan phase 1 |
| 1.1 | feature/backend-accounts-model | feat(backend): add accounts data model and initial migrations |
| 1.1 | feature/backend-accounts-model | feat(backend): add global error filter and input validation |
| 1.1 | feature/backend-accounts-model | test(frontend): run tests in a single shared worker |
| 1.1 | develop | Merge pull request #9 (feature/backend-accounts-model → develop) |
| 1.1 | develop | docs(project): update checklist and delivery summary after task 1.1 |
| 1.2 | feature/backend-otp | feat(backend): add Redis connection, rate limiter and Redis health check |
| 1.2 | feature/backend-otp | feat(backend): add phone normalization, audit log and SMS sender |
| 1.2 | feature/backend-otp | feat(backend): add verification codes with expiry, attempts and rate limits |
| 1.2 | feature/backend-otp | ci: add Redis service and document authentication |
| 1.2 | develop | docs(project): add Google sign-in to phase 1 plan |
| 1.2 | develop | Merge pull request #10 (feature/backend-otp → develop) |
| 1.2 | develop | docs(project): update checklist and delivery summary after task 1.2 |
| 1.3 | feature/backend-auth | feat(backend): make password optional and add external identities |
| 1.3 | feature/backend-auth | feat(backend): add argon2 passwords, sessions and global session guard |
| 1.3 | feature/backend-auth | feat(backend): add signup, login, logout, password reset and me routes |
| 1.3 | develop | Merge pull request #11 (feature/backend-auth → develop) |
| 1.3 | develop | docs(project): update checklist and delivery summary after task 1.3 |
| 1.3b | feature/backend-google-auth | feat(backend): add Google and frontend URL configuration |
| 1.3b | feature/backend-google-auth | feat(backend): add Google sign-in with phone verification |
| 1.3b | feature/backend-google-auth | test(backend): cover Google sign-in flow and document setup |
| 1.3b | develop | Merge pull request #12 (feature/backend-google-auth → develop) |
| 1.3b | develop | docs(project): update checklist and delivery summary after task 1.3b |
| 1.4 | feature/backend-roles-profile | feat(backend): add role-based access and hasPassword to profile |
| 1.4 | feature/backend-roles-profile | feat(backend): add profile, password change and owner role routes |
| 1.4 | feature/backend-roles-profile | feat(backend): add admin user listing and suspension |
| 1.4 | feature/backend-roles-profile | feat(backend): add admin bootstrap command and document roles |
| 1.4 | develop | Merge pull request #13 (feature/backend-roles-profile → develop) |
| 1.4 | develop | docs(project): update checklist and delivery summary after task 1.4 |
| 1.5 | feature/backend-agencies | feat(backend): add agency data model with invitation constraints |
| 1.5 | feature/backend-agencies | feat(backend): accept landline numbers for contact phones |
| 1.5 | feature/backend-agencies | feat(backend): add agency accounts, members and invitations |
| 1.5 | feature/backend-agencies | docs: document agency accounts |
| 1.5 | develop | Merge pull request #14 (feature/backend-agencies → develop) |
| 1.6 | feature/frontend-auth | feat(backend): trust a configurable number of proxies for client IP |
| 1.6 | feature/frontend-auth | feat(frontend): add typed API client proxied through Next.js |
| 1.6 | feature/frontend-auth | feat(frontend): add signup, login, Google and password reset screens |
| 1.6 | feature/frontend-auth | docs: document frontend setup and API proxy |
| 1.6 | feature/frontend-auth | feat(backend): classic signup with email, login by email or phone |
| 1.6 | feature/frontend-auth | feat(frontend): single-step signup form and phone verification in account |
| 1.6 | feature/frontend-auth | docs: describe the new signup and phone verification flow |
| 1.6 | develop | Merge pull request #15 (feature/frontend-auth → develop) |
| 1.6 | feature/frontend-profile | test(frontend): share navigation mock and add account test helpers |
| 1.6 | feature/frontend-profile | feat(frontend): add account layout and profile page |
| 1.6 | feature/frontend-profile | feat(frontend): add agency, member and invitation screens |
| 1.6 | feature/frontend-profile | docs(frontend): list account pages |
| 1.6 | develop | Merge pull request #16 (feature/frontend-profile → develop) |
| 1.6c | feature/frontend-toasts | feat(frontend): add toast notifications |
| 1.6c | feature/frontend-toasts | feat: confirm signup, login, logout and agency actions with a toast |
| 1.6c | feature/frontend-toasts | chore(frontend): regenerate API types |
| 1.6c | develop | Merge pull request #17 (feature/frontend-toasts → develop) |
| 1.6b | feature/backend-agency-roles | feat(backend): agency owner and manager roles with ownership transfer |
| 1.6b | feature/backend-agency-roles | feat(frontend): owner and manager roles in agency screens |
| 1.6b | feature/backend-agency-roles | docs: document agency roles, payout rules and the agency signup use case |
| 1.6b | develop | Merge pull request #18 (feature/backend-agency-roles → develop) |
| 1.6d | feature/frontend-role-navigation | feat(frontend): role-based account menu, role badges and agency creation page |
| 1.6d | feature/frontend-role-navigation | docs(frontend): owner-only agency actions in pages table |
| 1.6d | develop | Merge pull request #19 (feature/frontend-role-navigation → develop) |
| 1.6d | feature/frontend-phone-field | feat(backend): reject phone numbers with letters or symbols |
| 1.6d | feature/frontend-phone-field | feat(frontend): phone field with country code and email check on blur |
| 1.6d | feature/frontend-phone-field | feat(auth): return to the requested page after Google sign-in |
| 1.6d | feature/frontend-phone-field | style(backend): format auth schemas |
| 1.6d | feature/frontend-phone-field | feat(frontend): show toasts at the top of the screen |
| 1.6d | develop | Merge pull request #20 (feature/frontend-phone-field → develop) |
| 1.6d | feature/backend-email-signup | feat(backend): send verification codes by email or SMS |
| 1.6d | feature/backend-email-signup | feat(backend): email signup with code, phone asked only when needed |
| 1.6d | feature/backend-email-signup | feat(frontend): email signup, email change and phone setup when needed |
| 1.6d | feature/backend-email-signup | docs: describe email signup and phone verification on demand |
| 1.6d | develop | Merge pull request #21 (feature/backend-email-signup → develop) |
| 1.6d | feature/frontend-signup-intent | feat(backend): welcome page for new Google accounts and invitation link in SMS |
| 1.6d | feature/frontend-signup-intent | feat(frontend): ask what new users want to do after direct signup |
| 1.6d | develop | Merge pull request #22 (feature/frontend-signup-intent → develop) |
| 1.7 | feature/devops-playwright | feat(backend): test-only outbox providers for SMS and email |
| 1.7 | feature/devops-playwright | fix(frontend): avoid a second phone form on the profile page |
| 1.7 | feature/devops-playwright | test: add browser end-to-end tests with Playwright |
| 1.7 | develop | Merge pull request #23 (feature/devops-playwright → develop) |
| 1.7 | feature/backend-security-review | feat(backend): cap verification codes per account and invitations per user |
| 1.7 | feature/backend-security-review | feat: add HTTP security headers to the API and the site |
| 1.7 | feature/backend-security-review | docs: phase 1 security review |
| 1.7 | develop | Merge pull request #24 (feature/backend-security-review → develop) |
| 2.1 | feature/backend-file-storage | feat(backend): private file storage with content checks and signed links |
| 2.1 | feature/backend-file-storage | docs: describe private file storage |
| 2.1 | develop | Merge pull request #25 (feature/backend-file-storage → develop) |
| 2.2 | feature/backend-verification-data | feat(backend): verification requests with documents, decisions and status |
| 2.2 | feature/backend-verification-data | docs: describe identity and agency verification |
| 2.2 | develop | Merge pull request #26 (feature/backend-verification-data → develop) |
| 2.3 | feature/backend-person-verification | feat(backend): identity and driver license verification routes |
| 2.3 | feature/backend-person-verification | docs: document person verification routes |
| 2.3 | develop | Merge pull request #27 (feature/backend-person-verification → develop) |
| 2.4 | feature/backend-agency-verification | feat(backend): agency verification with owner identity check |
| 2.4 | feature/backend-agency-verification | docs: document agency verification |
| 2.4 | develop | Merge pull request #28 (feature/backend-agency-verification → develop) |
| 2.5 | feature/backend-admin-verification | feat(backend): admin review queue for verification requests |
| 2.5 | feature/backend-admin-verification | docs: describe verification review by admins |
| 2.5 | develop | Merge pull request #29 (feature/backend-admin-verification → develop) |
| 2.5 | feature/frontend-admin-verification | feat(frontend): admin screens to review verification requests |
| 2.5 | feature/frontend-admin-verification | docs: mention admin verification screens |
| 2.5 | develop | Merge pull request #30 (feature/frontend-admin-verification → develop) |
| 2.6 | feature/frontend-verification-screens | feat(frontend): send identity, license and agency documents for verification |
| 2.6 | feature/frontend-verification-screens | docs: describe verification screens and photo compression |
| 2.6 | develop | Merge pull request #31 (feature/frontend-verification-screens → develop) |
| 2.7 | feature/backend-notifications | feat(backend): in-app notifications and decision emails through a BullMQ queue |
| 2.7 | feature/backend-notifications | docs: describe notifications and the email queue |
| 2.7 | develop | Merge pull request #32 (feature/backend-notifications → develop) |
| 2.7 | feature/frontend-notifications | feat(frontend): notifications page with unread counter |
| 2.7 | feature/frontend-notifications | test: browser journey from document upload to admin decision |
| 2.7 | feature/frontend-notifications | docs: describe the notifications screen |
| 2.7 | develop | Merge pull request #33 (feature/frontend-notifications → develop) |
| 3.1 | feature/backend-vehicle-data | feat(backend): vehicle data model with pricing and listing statuses |
| 3.1 | feature/backend-vehicle-data | docs: describe vehicles, prices and listing life cycle |
| 3.1 | develop | Merge pull request #34 (feature/backend-vehicle-data → develop) |
| 3.2 | feature/backend-vehicle-photos | feat(backend): listing photos, public once the listing is published |
| 3.2 | feature/backend-vehicle-photos | docs: describe listing photo rules and visibility |
| 3.2 | develop | Merge pull request #35 (feature/backend-vehicle-photos → develop) |
| 3.3 | feature/backend-vehicle-listings | feat(backend): listings API for owners and agencies |
| 3.3 | feature/backend-vehicle-listings | docs: document listing routes and review conditions |
| 3.3 | develop | Merge pull request #36 (feature/backend-vehicle-listings → develop) |
| 3.4 | feature/backend-vehicle-documents | feat: vehicle documents reviewed by admins before a listing is published |
| 3.4 | feature/backend-vehicle-documents | docs: describe vehicle documents and their review |
| 3.4 | develop | Merge pull request #37 (feature/backend-vehicle-documents → develop) |
| 3.5 | feature/frontend-vehicle-listings | feat(frontend): listing form, photo manager and submission card |
| 3.5 | feature/frontend-vehicle-listings | feat(frontend): owner and agency vehicle pages |
| 3.5 | feature/frontend-vehicle-listings | test(frontend): listing screens |
| 3.5 | feature/frontend-vehicle-listings | docs: describe listing screens |
| 3.5 | develop | Merge pull request #38 (feature/frontend-vehicle-listings → develop) |
| 3.6 | feature/backend-vehicle-expiries | feat(backend): store document reminders and expiry notification types |
| 3.6 | feature/backend-vehicle-expiries | feat(backend): daily document expiry check and document renewal |
| 3.6 | feature/backend-vehicle-expiries | test(backend): document expiry reminders, suspension and renewal |
| 3.6 | feature/backend-vehicle-expiries | feat(frontend): vehicle documents card with renewal |
| 3.6 | feature/backend-vehicle-expiries | docs: describe document deadlines, suspension and renewal |
| 3.6 | develop | Merge pull request #39 (feature/backend-vehicle-expiries → develop) |
| 3.7 | feature/devops-vehicle-journey | test: browser journey from listing creation to publication |
| 3.7 | feature/devops-vehicle-journey | docs: review documentation at the end of phase 3 |
| 3.7 | develop | Merge pull request #41 (feature/devops-vehicle-journey → develop) |
| 4.1 | feature/backend-cities | feat(backend): configurable cities and listings attached to a city |
| 4.1 | feature/backend-cities | test(backend): cities and listings attached to a city |
| 4.1 | feature/backend-cities | feat(frontend): choose the listing city from the list |
| 4.1 | feature/backend-cities | docs: describe configurable cities |
| 4.1 | develop | Merge pull request #42 (feature/backend-cities → develop) |
| Design | develop | docs(design): freeze Figma, code is the design source of truth |
| Design | feature/frontend-mockups | feat(frontend): add mockup shell, shared blocks and brand/accent tokens |
| Design | feature/frontend-mockups | feat(frontend): add screen mockups for search, booking, payment, inspection, reviews, disputes and admin |
| Design | feature/frontend-mockups | docs(design): describe the screen mockups |
| Design | feature/frontend-mockups | feat(frontend): rental rules and blocked dates in the calendar mockup |
| Design | develop | Merge pull request #40 (feature/frontend-mockups → develop) |
| Design | feature/design-booking-rules | docs: validated booking, deposit, cancellation, commission and review rules |
| Design | develop | Merge pull request #44 (feature/design-booking-rules → develop) |
| Design | feature/frontend-mockups-more | feat(frontend): mockups for payment states, cancellation, return inspection, team, admin and help pages |
| Design | feature/frontend-mockups-more | style(frontend): format mockup price lines |
| Design | develop | Merge pull request #48 (feature/frontend-mockups-more → develop) |
| Design | feature/frontend-mockups-links | fix(frontend): point mockup links to the real public pages |
| Design | develop | Merge pull request #51 (feature/frontend-mockups-links → develop) |
| Design | feature/backend-late-cancellation-split | docs: late cancellation share goes to the owner minus commission |
| Design | develop | Merge pull request #53 (feature/backend-late-cancellation-split → develop) |
| 4.2 | feature/backend-vehicle-calendar | feat(backend): unavailability periods and rental settings in the database |
| 4.2 | feature/backend-vehicle-calendar | feat(backend): vehicle calendar, rental settings and public availability |
| 4.2 | feature/backend-vehicle-calendar | test(backend): vehicle calendar and rental settings |
| 4.2 | feature/backend-vehicle-calendar | docs: describe the vehicle calendar and rental settings |
| 4.2 | feature/backend-vehicle-calendar | test(frontend): wait for the city list before filling the listing form |
| 4.2 | develop | Merge pull request #43 (feature/backend-vehicle-calendar → develop) |
| 4.3 | feature/backend-photo-thumbnails | feat(backend): store photo thumbnails |
| 4.3 | feature/backend-photo-thumbnails | feat(backend): upload and serve photo thumbnails |
| 4.3 | feature/backend-photo-thumbnails | test(backend): photo thumbnails |
| 4.3 | feature/backend-photo-thumbnails | feat(frontend): create photo thumbnails in the browser |
| 4.3 | feature/backend-photo-thumbnails | docs: describe photo thumbnails |
| 4.3 | feature/backend-photo-thumbnails | docs: fix code formatting in the photos section |
| 4.3 | develop | Merge pull request #45 (feature/backend-photo-thumbnails → develop) |
| 4.4 | feature/backend-public-search | feat(backend): public listing search and listing page |
| 4.4 | feature/backend-public-search | test(backend): public listing search and listing page |
| 4.4 | feature/backend-public-search | chore(frontend): regenerate API types for the public search |
| 4.4 | feature/backend-public-search | docs: describe the public search and listing page |
| 4.4 | feature/backend-public-search | style(backend): format listing schemas |
| 4.4 | develop | Merge pull request #46 (feature/backend-public-search → develop) |
| 4.5 | feature/frontend-vehicle-calendar | feat(frontend): vehicle calendar with blocked dates and rental rules |
| 4.5 | feature/frontend-vehicle-calendar | test(frontend): vehicle calendar card; remove the calendar mockup |
| 4.5 | feature/frontend-vehicle-calendar | docs: describe the vehicle calendar screen |
| 4.5 | develop | Merge pull request #47 (feature/frontend-vehicle-calendar → develop) |
| 4.6 | feature/frontend-public-pages | feat(frontend): public home, search and listing pages |
| 4.6 | feature/frontend-public-pages | test(frontend): public home, search address and listing card |
| 4.6 | feature/frontend-public-pages | test: accept each worktree's test database in reset guards |
| 4.6 | feature/frontend-public-pages | test(e2e): guest finds a listing and prices their dates |
| 4.6 | feature/frontend-public-pages | docs: public search and listing screens |
| 4.6 | develop | Merge pull request #49 (feature/frontend-public-pages → develop) |
| 4.6 | feature/frontend-remove-public-mockups | chore(frontend): remove home, search and vehicle mockups now built as real pages |
| 4.6 | develop | Merge pull request #50 (feature/frontend-remove-public-mockups → develop) |
| 4.7 | feature/devops-phase4-closure | test(e2e): guest journey on a phone with page weight budget |
| 4.7 | feature/devops-phase4-closure | perf(frontend): load the main listing photo first |
| 4.7 | feature/devops-phase4-closure | docs: review documentation at the end of phase 4 |
| 4.7 | develop | Merge pull request #52 (feature/devops-phase4-closure → develop) |
| 5.0 | feature/backend-bookings-use-cases | docs: booking use cases for phase 5 |
| 5.0 | develop | Merge pull request #54 (feature/backend-bookings-use-cases → develop) |
| 5.1 | feature/backend-bookings-model | feat(backend): booking data model with date locking guaranteed by the database |
| 5.1 | feature/backend-bookings-model | test: keep the test reset on Redis db 1 only |
| 5.1 | develop | Merge pull request #55 (feature/backend-bookings-model → develop) |
| 5.2 | feature/backend-bookings-request | feat(backend): booking requests with frozen price and renter checks |
| 5.2 | develop | Merge pull request #56 (feature/backend-bookings-request → develop) |
| 5.3 | feature/backend-bookings-response | feat(backend): owners and agencies accept or decline booking requests |
| 5.3 | develop | Merge pull request #57 (feature/backend-bookings-response → develop) |
| 5.4 | feature/backend-bookings-expiry | feat(backend): expire unanswered and unpaid bookings on time |
| 5.4 | develop | Merge pull request #58 (feature/backend-bookings-expiry → develop) |
| 5.5 | feature/backend-bookings-cancel | feat(backend): booking cancellation by renter or owner with the refund policy |
| 5.5 | develop | Merge pull request #59 (feature/backend-bookings-cancel → develop) |
| 5.6 | feature/backend-agency-drivers | docs: agency driver use case |
| 5.6 | feature/backend-agency-drivers | feat: agency drivers, assignment to bookings and driver missions |
| 5.6 | feature/backend-agency-drivers | style(backend): format driver schemas |
| 5.6 | develop | Merge pull request #60 (feature/backend-agency-drivers → develop) |
| 5.7 | feature/frontend-bookings-renter | feat(frontend): renter booking screens, from request to cancellation |
| 5.7 | develop | Merge pull request #61 (feature/frontend-bookings-renter → develop) |
| 5.8 | feature/frontend-bookings-owner | feat(frontend): owner, agency and driver booking screens |
| 5.8 | develop | Merge pull request #62 (feature/frontend-bookings-owner → develop) |
| 5.9 | feature/devops-phase5-closure | fix(frontend): phone verification on the booking summary and page overflow on phones |
| 5.9 | feature/devops-phase5-closure | test: phase 5 closure, booking journey in the browser |
| 5.9 | feature/devops-phase5-closure | docs: review documentation at the end of phase 5 |
| 5.9 | develop | Merge pull request #63 (feature/devops-phase5-closure → develop) |
| 6.0 | feature/backend-payments-use-cases | docs: payment use cases for phase 6 |
| 6.0 | feature/backend-payments-use-cases | docs: check payment rules against the official FeexPay documentation |
| 6.0 | feature/backend-payments-use-cases | docs(project): tidy phase 6 decisions paragraph |
| 6.0 | develop | Merge pull request #64 (feature/backend-payments-use-cases → develop) |
| 6.1 | feature/backend-payments-model | feat(backend): payment data model and settings |
| 6.1 | develop | Merge pull request #65 (feature/backend-payments-model → develop) |
| 6.2 | feature/backend-payment-provider | feat(backend): payment provider interface, FeexPay adapter and webhook |
| 6.2 | develop | Merge pull request #66 (feature/backend-payment-provider → develop) |
| 6.3 | feature/backend-booking-payment | feat(backend): pay an accepted booking |
| 6.3 | develop | Merge pull request #67 (feature/backend-booking-payment → develop) |
| 6.4 | feature/backend-refunds | feat(backend): refunds and the transfer queue |
| 6.4 | develop | Merge pull request #68 (feature/backend-refunds → develop) |
| 6.5 | feature/backend-payouts | feat(backend): payout accounts and payouts |
| 6.5 | develop | Merge pull request #69 (feature/backend-payouts → develop) |
| 6.6 | feature/frontend-renter-payment | feat(frontend): renter payment and refund screens |
| 6.6 | develop | Merge pull request #70 (feature/frontend-renter-payment → develop) |
| 6.7 | feature/frontend-payouts | feat(frontend): owner and agency payouts screen |
| 6.7 | develop | Merge pull request #71 (feature/frontend-payouts → develop) |
| 6.8 | feature/payments-closure | feat: reveal plate and contacts once a booking is paid |
| 6.8 | feature/payments-closure | test(e2e): payment journey in the browser |
| 6.8 | feature/payments-closure | docs: review documentation at the end of phase 6 |
| 6.8 | develop | Merge pull request #72 (feature/payments-closure → develop) |
| 7.0 | feature/inspections-use-cases | docs: contract and inspection use cases for phase 7 |
| 7.0 | develop | Merge pull request #73 (feature/inspections-use-cases → develop) |
| 7.1 | feature/inspections-model | feat(backend): contract and inspection data model |
| 7.1 | develop | Merge pull request #74 (feature/inspections-model → develop) |
| 7.2 | feature/backend-contract | feat(backend): frozen rental contract and its PDF |
| 7.2 | develop | Merge pull request #75 (feature/backend-contract → develop) |
| 7.3 | feature/backend-departure-inspection | feat(backend): departure inspection and rental start |
| 7.3 | develop | Merge pull request #76 (feature/backend-departure-inspection → develop) |
| 7.4 | feature/backend-return-inspection | feat(backend): return inspection, deposit settlement and deadlines |
| 7.4 | develop | Merge pull request #77 (feature/backend-return-inspection → develop) |
| 7.5 | feature/frontend-contract | feat(frontend): rental contract screens |
| 7.5 | develop | Merge pull request #78 (feature/frontend-contract → develop) |
| 7.6 | feature/frontend-departure-inspection | feat(frontend): departure inspection screens |
| 7.6 | develop | Merge pull request #79 (feature/frontend-departure-inspection → develop) |
| 7.7 | feature/frontend-return-inspection | feat(frontend): return inspection and deposit screens |
| 7.7 | develop | Merge pull request #80 (feature/frontend-return-inspection → develop) |
| 7.8 | feature/inspections-closure | test(e2e): contract and inspections journey in the browser |
| 7.8 | feature/inspections-closure | docs: review documentation at the end of phase 7 |
| 7.8 | develop | Merge pull request #81 (feature/inspections-closure → develop) |
| 8.0 | feature/reviews-use-cases | docs: review and notification use cases for phase 8 |
| 8.0 | develop | Merge pull request #82 (feature/reviews-use-cases → develop) |
| 8.1 | feature/reviews-model | feat(backend): review, report and email choice data model |
| 8.1 | develop | Merge pull request #83 (feature/reviews-model → develop) |
| 8.2 | feature/backend-reviews | feat(backend): cross reviews with blind publication |
| 8.2 | develop | Merge pull request #84 (feature/backend-reviews → develop) |
| 8.3 | feature/backend-review-profiles | feat(backend): public profiles, published reviews and reports |
| 8.3 | develop | Merge pull request #85 (feature/backend-review-profiles → develop) |
| 8.4 | feature/backend-notification-reminders | feat(backend): booking reminders, HTML emails and email choices |
| 8.4 | develop | Merge pull request #86 (feature/backend-notification-reminders → develop) |
| 8.5 | feature/review-screens | feat(frontend): leave a review after a rental |
| 8.5 | develop | Merge pull request #87 (feature/review-screens → develop) |
| 8.6 | feature/review-pages | feat(frontend): reviews on listings and public profiles, with reports |
| 8.6 | develop | Merge pull request #88 (feature/review-pages → develop) |
| 8.7 | feature/email-choices-screens | feat(frontend): email choices and one-click unsubscribe |
| 8.7 | develop | Merge pull request #89 (feature/email-choices-screens → develop) |
| 8.8 | feature/phase-8-closure | test(e2e): reviews and email choices journey in the browser |
| 8.8 | feature/phase-8-closure | docs: review documentation at the end of phase 8 |
| 8.8 | develop | Merge pull request #90 (feature/phase-8-closure → develop) |
| 9.0 | feature/admin-use-cases | docs: administration and dispute use cases for phase 9 |
| 9.1 | feature/disputes-model | feat(backend): dispute, set-aside payment and suspension data model |
| 9.1 | feature/disputes-model | fix(backend): let a no-show decision refund from the price still held |
| 9.1 | feature/disputes-model | fix(backend): allow dispute and set-aside transfer reasons |
| 9.2 | feature/backend-disputes | feat(backend): disputes with holds and operator decision (9.2) |
| 9.3 | feature/backend-admin | feat(backend): operator API for money, reviews, accounts and listings (9.3) |
| 9.4 | feature/frontend-disputes | feat(frontend): dispute screens for renters and owners (9.4) |
| 9.5 | feature/frontend-admin-disputes | feat(frontend): admin dashboard and dispute screens (9.5) |
| 9.6 | feature/frontend-admin-money | feat(frontend): admin review moderation and money screens (9.6) |
| 9.7 | feature/frontend-admin-catalog | feat(frontend): admin accounts, listings, cities, settings and audit screens (9.7) |
| 9.8 | feature/phase-9-closure | test(e2e): disputes and administration journey in the browser |
| 9.8 | feature/phase-9-closure | docs: review documentation at the end of phase 9 |
| 9.0 | develop | Merge pull request #91 (feature/admin-use-cases → develop) |
| 9.1 | develop | Merge pull request #92 (feature/disputes-model → develop) |
| 9.2 | develop | Merge pull request #93 (feature/backend-disputes → develop) |
| 9.3 | develop | Merge pull request #94 (feature/backend-admin → develop) |
| 9.4 | develop | Merge pull request #95 (feature/frontend-disputes → develop) |
| 9.5 | develop | Merge pull request #96 (feature/frontend-admin-disputes → develop) |
| 9.6 | develop | Merge pull request #97 (feature/frontend-admin-money → develop) |
| 9.7 | develop | Merge pull request #98 (feature/frontend-admin-catalog → develop) |
| 9.8 | develop | Merge pull request #99 (feature/phase-9-closure → develop) |
| 10.0 | feature/preproduction-plan | docs: pre-production plan, closed beta and personal data use cases for phase 10 |
| 10.1 | feature/devops-production-stack | feat(devops): Docker images and production stack (10.1) |
| 10.2 | feature/backend-real-providers | feat(backend): send e-mails with Brevo and SMS with BulkGate (10.2) |
| 10.3 | feature/devops-hardening | feat(devops): content policy, per-visitor rate limits and image review (10.3) |
| 10.4 | feature/backend-personal-data | feat(backend): personal data export, account deletion and retention purges (10.4) |
| 10.5 | feature/backend-closed-beta | feat(backend): closed beta invitation codes (10.5) |
| 10.6 | feature/frontend-beta-screens | feat(frontend): beta, personal data and legal screens (10.6) |
| 10.7 | feature/devops-monitoring-backups | feat(devops): structured logs, error tracking, alerts and encrypted backups (10.7) |
| 10.8 | feature/perf-load-budgets | feat(perf): load tests, mobile budgets and public page cache (10.8) |
| 10.9 | feature/devops-delivery | feat(devops): continuous delivery, shared edge proxy and operations guide (10.9) |
| 10.9 | feature/devops-delivery | fix(backend): generate Prisma imports with .js in the API image |
| 10.9 | feature/devops-delivery | test(e2e): wait for the cached search to show a new listing |
| 10.0 | develop | Merge pull request #100 (feature/preproduction-plan → develop) |
| 10.1 | develop | Merge pull request #101 (feature/devops-production-stack → develop) |
| 10.2 | develop | Merge pull request #102 (feature/backend-real-providers → develop) |
| 10.3 | develop | Merge pull request #103 (feature/devops-hardening → develop) |
| 10.4 | develop | Merge pull request #104 (feature/backend-personal-data → develop) |
| 10.5 | develop | Merge pull request #105 (feature/backend-closed-beta → develop) |
| 10.6 | develop | Merge pull request #106 (feature/frontend-beta-screens → develop) |
| 10.7 | develop | Merge pull request #107 (feature/devops-monitoring-backups → develop) |
| 10.8 | develop | Merge pull request #108 (feature/perf-load-budgets → develop) |
| 10.9 | develop | Merge pull request #109 (feature/devops-delivery → develop) |

## Blocages
| Date | Tâche | Blocage | Résolution |
|------|-------|---------|------------|
| 2026-11-24 | 0.3 | Docker Desktop ne démarrait pas : virtualisation AMD-V désactivée dans le BIOS (WSL2 impossible) | Virtualisation activée dans le BIOS + `wsl --install --no-distribution` |
| 2026-11-24 | 0.3 | MinIO ne publie plus d'images Docker (Docker Hub 404, Quay.io 401) | Remplacé par RustFS 1.0.6 (décision validée) ; README mis à jour |
| 2026-11-24 | 0.3 | Bootstrap de buckets intégré à RustFS 1.0.6 cassé (Public Access Block non supporté) | Service `rustfs-init` séparé avec la CLI `rc` |
| 2026-11-24 | 0.4 | Historique Git réécrit (messages nettoyés, fichier local retiré) et force push de develop | Sauvegarde bundle créée avant ; main non modifiée |
| 2026-11-24 | 0.4b | API refusait de démarrer avec une variable d'environnement vide (`SWAGGER_ENABLED=`) | Variable vide traitée comme absente |
| 2026-11-24 | 0.5 | Workers Vitest dépassant leur délai de démarrage (jsdom + forks, poste lent) | happy-dom + pool `threads` |
| 2026-11-24 | 0.5 | Tests e2e backend : démarrage de l'app > 10 s sous charge | `hookTimeout` e2e porté à 60 s |
| 2026-11-24 | 0.5 | `next dev` générait un fichier non désiré à la racine du frontend | Désactivé dans `next.config.ts` et ignoré par Git |
| 2026-11-25 | 0.6 | Formule Figma Starter : 3 pages par fichier, 1 mode par collection, quota d'appels atteint | Personas dans un FigJam séparé, mode clair seul ; design system finalisé dans le code |
| 2026-11-25 | 0.6 | Logotype SVG en texte : rendu dépendant des polices | Logotype en composant HTML/CSS ; version vectorisée à exporter depuis Figma |
| 2026-11-25 | 0.6 | Docker ne démarrait plus après redémarrage (erreur WSL) | `wsl --shutdown` puis relance de Docker Desktop |
| 2026-11-25 | 0.6 | Tests frontend instables sous charge | Paquets testés l'un après l'autre, 2 workers Vitest max |
| 2026-11-25 | 0.7 | Protection de branche refusée par GitHub (dépôt privé, compte Free) | Garde-fou local `.githooks/pre-push` (option C) ; GitHub Pro à envisager avec d'autres contributeurs |
| 2026-11-25 | 1.1 | Tests frontend : démarrage d'un worker Vitest > 60 s à froid (délai non configurable) sur poste saturé (CPU 100 %, 1 Go libre) | 1 worker à environnement partagé ; CI de référence ; exclusion Defender proposée |
| 2026-11-25 | 1.1 | Processus `nest start --watch` resté actif et relancé en arrière-plan | Processus arrêtés ; arrêt par le surveillant, pas seulement par le port |
| 2026-11-25 | 1.2 | Tests e2e concurrents sur la même base et délais de 5 s dépassés | Fichiers e2e séquentiels, 30 s par test |
| 2026-11-25 | 1.3 | Accents abîmés lors d'un test manuel avec `curl` sous Windows (arguments non UTF-8) | Problème côté client, pas API ; test e2e « Aïcha Houénou » ajouté |
| 2026-11-25 | 1.3b | Essai réel : code SMS d'un numéro saisi avec un autre numéro (400) | Comportement voulu (code lié au numéro) ; échange Google validé de bout en bout avec un vrai compte |
| 2026-11-26 | 1.4 | Paramètres `@Query` absents de Swagger (schéma Zod nommé non développé) | Schéma sans `id`, règle documentée, garde-fou OpenAPI étendu |
| 2026-11-26 | 1.4 | Essai de `admin:create` qui vidait le journal d'audit de la base de développement (bloqué) | Essai refait sur la base de test |
| 2026-11-26 | 1.5 | Numéro fixe d'agence refusé (schéma « mobile uniquement » réutilisé) | `phoneNumberSchema` (fixe ou mobile) pour les contacts ; mobile pour comptes et invitations |
| 2026-11-26 | 1.5 | Prisma 7 : `migrate dev` ne régénère plus le client (erreurs de typage) | Script `prisma:migrate` enchaîne `prisma generate` |
| 2026-11-26 | 1.6 | Next.js n'ajoute pas l'IP du visiteur à `X-Forwarded-For` : l'audit voyait l'IP du relais | Variable `TRUST_PROXY` (1 en production derrière le serveur frontal) |
| 2026-11-26 | 1.6 | Parcours d'inscription par SMS jugé peu clair à l'essai | Formulaire classique, vérification du numéro déplacée dans le compte |
| 2026-11-26 | 1.6 | Migration « e-mail obligatoire » : 2 comptes de développement sans e-mail | Adresses fictives ajoutées (admin@example.com, test-relais@example.com), données conservées |
| 2026-11-26 | 1.6 | Tests : modules partagés entre fichiers (`isolate: false`), un écran gardait la simulation de navigation d'un autre fichier | Simulation unique de `next/navigation` dans `vitest.setup.ts`, réinitialisée après chaque test |
| 2026-11-26 | 1.6 | Build : `usePathname` hors `<Suspense>` refusé sur la route dynamique `/compte/agences/[id]` (cacheComponents) | Navigation et chargement du profil placés dans des `<Suspense>` |
| 2026-11-27 | 1.6b | Fichiers supprimés sur le PC hors de toute commande du projet (`gh.exe`, lanceurs `.cmd` de node_modules, un fichier de Prisma, `backend/.env`, `frontend/.env.local`) ; rien dans la corbeille, rien dans Defender | Dépendances réinstallées (`pnpm install --force`), `gh` réinstallé (winget), fichiers .env recréés depuis les modèles (nouvel OTP_SECRET, identifiants Google remis par l'utilisateur). Cause à identifier (logiciel de nettoyage ?) |
| 2026-11-27 | 1.6d | `nest start --watch` plante sous Windows au redémarrage (`taskkill` de l’ancien processus échoue) | Relance manuelle de l’API ; sans effet sur le code |
| 2026-11-27 | 1.6d | Session refusée tant que l’e-mail n’est pas confirmé : un compte Google existant à l’adresse non confirmée aurait tourné en boucle | Connexion Google : confirme l’adresse si c’est celle attestée par Google ; sinon renvoi vers la connexion (`email-non-confirme`) |
| 2026-11-28 | 1.7 | Next.js (cacheComponents) garde la page précédente masquée dans le document : deux champs « mot de passe » coexistent après une redirection | Sélecteurs Playwright par rôle et nom accessible (éléments masqués ignorés) |
| 2026-11-29 | 2.3 | Docker arrêté après le redémarrage du PC : base et stockage injoignables pour les tests | Docker Desktop relancé, puis `pnpm infra:up` |
| 2026-11-29 | 2.7 | BullMQ : script de compilation de `msgpackr-extract` (accélération native facultative) bloqué par pnpm | Refusé explicitement dans `allowBuilds` ; BullMQ fonctionne sans |
| 2026-11-29 | 3.3 | Échecs e2e trompeurs (404, « write conflict ») : une série de tests lancée pendant une autre, sur la même base de test | Tests relancés seuls (verts) ; ne jamais lancer deux séries e2e en même temps |
| 2026-11-30 | 3.4 | Contrôles complets en « build KO » : la branche suivante avait été modifiée pendant leur exécution | Code recompilé (OK) ; ne plus modifier les fichiers pendant une série de contrôles |
| 2026-11-30 | 3.5 | Arrêt brutal du PC : deux fichiers en cours de création remplis d’octets nuls, Docker arrêté | Fichiers réécrits ; dépôt, fichiers suivis, .env et bases vérifiés intacts ; Docker relancé ; progression désormais commitée par étapes sur la branche |
| 2026-11-30 | 0.6 | Quota d'appels Figma (formule Starter) de nouveau épuisé après quelques appels | Figma figé en l'état ; l'interface continue sans Figma, le code reste la source de vérité |
| 2026-11-30 | 3.6 | Deux sessions de travail dans le même dossier : changement de branche pendant une série de contrôles (résultats locaux faussés) | Chaque session dans sa propre copie (worktree `vehicle-marketplace-vehicules`) ; message à l’autre session avant toute série de tests sur la base ; suivi édité après un pull de develop |
| 2026-11-30 | 3.7 | Parcours dans le navigateur bloqués par la limite de 10 inscriptions par connexion (toute la série depuis une seule adresse) | Chaque personne simulée a sa propre adresse (`e2e/support/fixtures.ts`) ; limite inchangée dans l’application |
| 2026-11-30 | 4.1 | Poste très chargé (deux sessions) : tests e2e de l’API en 14 min, vérification des types en plusieurs minutes | Contrôles sans base en local, tests sur la base confiés à la CI ; une seule série sur la base à la fois |
| 2026-11-30 | 4.6 | Fichiers disparus du disque le même matin (`prisma/build/index.js`, `chrome-headless-shell.exe`) : outils introuvables | Dépendances réinstallées depuis le lockfile, Chromium réinstallé ; cause probable : antivirus (à vérifier dans l’historique de protection de Windows) |
| 2026-11-30 | 4.6 | Garde-fous des tests limités à la base `vehicle_marketplace_test` et à Redis 1 : seconde copie de travail impossible à tester | Base de test dont le nom finit par `_test`, Redis 1 ou 3 ; chaque copie a ses propres bases |
| 2026-11-30 | 4.7 | Docker Desktop arrêté deux fois dans la journée (API sans base ni Redis) | Redémarré, données intactes ; à surveiller |
| 2026-11-30 | 5.1 | Fichiers `.js` de nouveau effacés de `node_modules` (`@aws-sdk`, `@smithy`, modifiés à 06:15) : fausses erreurs de types sur `s3-file-storage.ts`, tests e2e impossibles à lancer | `pnpm install --force --frozen-lockfile` (le simple `pnpm install` ne voit rien) ; cause toujours à identifier (antivirus ?) |
| 2026-11-30 | 5.1 | Seconde copie de travail `vehicle-marketplace-vehicules` supprimée, avec ses bases PostgreSQL et Redis 2 et 3 | Retour à une seule session ; les tests ne réinitialisent plus que Redis 1 |
| 2026-12-01 | 5.6 | Docker Desktop de nouveau arrêté (troisième fois) : base injoignable pendant une migration | Relancé, conteneurs sains, données intactes (vérifiées) ; à surveiller, voir les paramètres de démarrage et de mise en veille de Docker Desktop |
| 2026-12-01 | 5.6 | CI en échec sur le formatage d’un fichier : le contrôle local passait par `tail`, qui masque le code de retour | Fichier formaté ; contrôles locaux désormais lus par leur code de retour |

Figma figé en l'état (fondations et planche d'identité) ; le design system évolue dans le code (`/design-system`). Reportés : composants Button/TextField dans Figma, finition du FigJam, logotype vectoriel. Maquettes des écrans des phases 4 à 9 sur `/maquettes` (PR #40) ; six règles métier qui en découlent validées (PR #44). Reste à décider avant la phase 5 : répartition des 50 % retenus en cas d'annulation tardive.
