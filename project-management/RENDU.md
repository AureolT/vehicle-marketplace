# RENDU — État de ce qui est livré

Dernière mise à jour : 2026-12-04 (tâche 10.9 — dernière version publiée : **v0.0.1**)

Vue d'ensemble de ce qui fonctionne aujourd'hui. Le détail tâche par tâche est dans
[`MASTER_CHECKLIST.md`](MASTER_CHECKLIST.md), le planning dans [`ROADMAP.md`](ROADMAP.md).

> **Où en est-on ?** Les **phases 0 à 9 sont terminées** sur `develop` : comptes et agences, vérification
> d'identité, annonces, calendrier et recherche, réservations, paiements avec FeexPay (Mobile Money et carte,
> remboursements, versements), contrats et états des lieux de départ et de retour avec la caution, avis croisés
> publiés à l'aveugle, profils publics, rappels et e-mails mis en forme avec le choix des e-mails, litiges
> tranchés par l'opératrice et espace d'administration. La **pré-production (phase 10)** y est fusionnée :
> images Docker et pile de production, e-mails et SMS réels, durcissement, données personnelles, bêta fermée sur
> invitation, surveillance et sauvegardes, performances, livraison continue et guide d'exploitation.
> Seule la phase 0 est publiée sur `main`, en version
> [v0.0.1](https://github.com/AureolT/vehicle-marketplace/releases/tag/v0.0.1) ; les versions v0.1.0 à v0.10.0
> attendent l'accord pour `main`. Prochaine étape : le serveur, puis l'ouverture de la bêta
> ([`EXPLOITATION.md`](../documentation/EXPLOITATION.md#ouvrir-la-bêta)).

## Infrastructure — tâche 0.3

- Docker lance **PostgreSQL 17** (base de développement + base de test), **Redis 7.4** et
  **RustFS** (stockage de fichiers compatible S3, à la place de MinIO qui ne publie plus d'images).
- Services accessibles uniquement depuis le poste local, protégés par mot de passe,
  données conservées dans des volumes Docker.
- Démarrage : `pnpm infra:up` — détails dans [`devops/docker/README.md`](../devops/docker/README.md).

## Backend / API — tâche 0.4 + documentation Swagger

- API **NestJS 12** servie sous `/api/v1`, connectée à PostgreSQL via **Prisma 7**
  (aucune table pour l'instant).
- Configuration validée au démarrage : l'API refuse de démarrer si une variable est absente ou invalide.
- Route disponible : `GET /api/v1/health` (vérifie la base de données ; aucun détail technique exposé).
- Documentation **Swagger** sur `/api/docs` (désactivée par défaut en production) ;
  un test échoue si une route n'y est pas documentée.
- Conventions de l'API (versions, erreurs, pagination, montants) :
  [`documentation/API_DOCUMENTATION.md`](../documentation/API_DOCUMENTATION.md).
- Tests : 10 unitaires et 10 e2e, tous réussis.
- Détails : [`backend/README.md`](../backend/README.md).

## Frontend — tâche 0.5

- Application **Next.js 16** + **Tailwind CSS 4**, en français, mobile-first.
- Pages : accueil temporaire aux couleurs de Dohoun (logo, engagements de confiance) et page 404.
- Sobriété en données : polices système, pages statiques. Poids de l'accueil (gzip) :
  HTML 2,5 Ko, CSS 3 Ko, JS 174 Ko.
- Tests : 14 tests (pages et composants), tous réussis.
- Démarrage : `pnpm dev:frontend` — détails dans [`frontend/README.md`](../frontend/README.md).

## Design — tâche 0.6

- **Nom** : Dohoun. **Couleurs** : vert profond (confiance) et ocre (soleil), contrastes
  vérifiés (texte ≥ 4,5:1). **Typographie** : polices système, aucun téléchargement.
- **Logo** : symbole « d » vert avec point ocre (aussi favicon) et logotype « dohoun ».
- **Design system dans le code** : jetons de couleurs, typographie et arrondis ; composants
  Bouton et Champ de saisie, accessibles et testés. Aperçu en développement : `/design-system`.
- **Personas** (5) et **parcours** (location, mise en location, vérification d'identité, litige).
- **Figma** : fichier Design System (variables, styles de texte, planche d'identité) et tableau
  FigJam créés ; figés en l'état, le code est la source de vérité du design system.
- Détails : [`designer/README.md`](../designer/README.md).

## Intégration continue — tâche 0.7

- **GitHub Actions** sur chaque Pull Request et chaque push vers `develop` et `main` :
  lint, types, format, tests unitaires, build, puis tests e2e de l'API sur une vraie base
  PostgreSQL. Durée : environ 1 minute par job.
- La documentation de l'API (`openapi.json`) est exportée à chaque exécution et téléchargeable
  depuis l'onglet *Actions* de GitHub.
- **Protection de `main`** : impossible côté GitHub avec un dépôt privé en formule gratuite.
  Un garde-fou installé automatiquement sur le poste refuse tout envoi direct vers `main`
  et toute réécriture de l'historique de `develop`.
- Détails : [`devops/ci-cd/README.md`](../devops/ci-cd/README.md).

## Qualité et règles du dépôt

- Contrôles disponibles à la racine pour tout le monorepo : `pnpm lint`, `pnpm typecheck`,
  `pnpm format:check`, `pnpm test`, `pnpm test:e2e`, `pnpm build`.
- Commits courts au format Conventional Commits, passage par Pull Request vers `develop`,
  fusion uniquement avec la CI au vert.
- Secrets jamais versionnés (seuls les fichiers `.env.example` le sont).
- Télémétries tierces désactivées (NestJS Observe, Next.js, Scarf).

## Versions

| Version | Date       | Contenu                                   |
|---------|------------|-------------------------------------------|
| v0.0.1  | 2026-11-25 | Phase 0 : initialisation (socle technique) |

## Phase 1 — Comptes et authentification (en cours)

Choix retenus : inscription classique (prénom, nom, e-mail, téléphone, mot de passe), connexion
par e-mail ou numéro, ou avec Google ; numéro vérifié par SMS depuis le compte ; sessions révocables
en base avec cookie sécurisé ; fournisseur SMS réel choisi avant la mise en ligne.

- **1.1 — Modèle de données** ✅ : tables des utilisateurs, rôles, sessions, codes SMS et journal
  d'audit ; aucun secret stocké en clair ; contraintes en base (téléphone international, e-mail
  normalisé). Format d'erreur unique et validation des formulaires (liste des champs invalides).
  Détails : [`documentation/MODELE_DONNEES.md`](../documentation/MODELE_DONNEES.md).
- **1.2 — Codes SMS et anti-abus** ✅ : codes à 6 chiffres valables 10 minutes, 5 essais,
  à usage unique, jamais stockés en clair ; limites d'envoi par numéro et par adresse IP (Redis) ;
  numéros béninois saisis localement acceptés ; SMS affichés dans les logs en développement
  (vrai fournisseur obligatoire avant la production). Détails :
  [`documentation/AUTHENTIFICATION.md`](../documentation/AUTHENTIFICATION.md).
- **1.3 — Inscription et connexion** ✅ : on peut créer un compte (code SMS), se connecter,
  se déconnecter, réinitialiser son mot de passe et consulter son profil via l'API. Mots de passe
  argon2id, sessions par cookie sécurisé révocables, toute route privée par défaut, blocage après
  5 échecs de connexion, l'API ne révèle jamais si un numéro a un compte, journal d'audit.
- **1.3b — Connexion avec Google** ✅ : « Continuer avec Google », puis vérification du téléphone
  par SMS ; rattachement à un compte existant ou création d'un compte sans mot de passe. Flux
  sécurisé (PKCE, protection contre le rejeu et la connexion forcée). Essai réel validé avec un vrai
  compte Google.
- **1.4 — Rôles, profil et administration** ✅ : chaque utilisateur modifie son profil, change ou
  définit son mot de passe (autres appareils déconnectés) et peut devenir propriétaire. Les
  administrateurs listent et recherchent les comptes, suspendent ou réactivent un compte (motif
  obligatoire, sessions fermées). Le premier administrateur se crée par une commande sécurisée.
- **1.5 — Comptes Agence** ✅ : tout utilisateur peut créer une agence (il en devient gérant),
  inviter des membres par SMS (gérant ou gestionnaire), gérer leurs rôles ; une agence garde
  toujours au moins un gérant ; elle reste « en attente de vérification » jusqu'à la phase 2.
  Détails : [`documentation/AGENCES.md`](../documentation/AGENCES.md).
- **1.6 — Écrans du site, première partie** ✅ : pages Connexion, Créer un compte (un seul
  formulaire, mot de passe affichable), Dernière étape après Google, Mot de passe oublié et Mon compte
  (badges « vérifié », vérification du numéro par code SMS). Le site relaie les appels vers l'API,
  dont il reprend automatiquement les types. Le parcours d'inscription a été simplifié après essai :
  plus de code SMS à l'inscription ; un numéro vérifié est exigé pour rejoindre une agence.
- **1.6 — Écrans du site, seconde partie** ✅ : espace « Mon compte » avec navigation (Mon compte,
  Profil, Agences) et retour automatique sur la page demandée après connexion. Profil : nom, e-mail,
  mot de passe (ou définition pour un compte Google), devenir propriétaire. Agences : création, fiche
  modifiable, membres, invitations par SMS, invitations reçues à accepter ou refuser.
- **1.6c — Messages de confirmation** ✅ : bandeau temporaire après inscription, connexion (dont Google),
  déconnexion, vérification du numéro et actions sur les agences ; lu par les lecteurs d’écran.
- **1.6b — Rôles d’agence** ✅ : Titulaire et Gérant (cumulables), question « Gérerez-vous vous-même
  l’agence ? » à la création, gérant invité par SMS, transfert de titularité confirmé par code SMS ; le titulaire
  garde tous les droits et ne peut pas partir sans transférer. Règles de versement décrites dans
  [`documentation/PAIEMENTS.md`](../documentation/PAIEMENTS.md) (rien de codé).
- **1.6d — Inscription par e-mail et parcours selon le profil** ✅ : inscription avec prénom, nom, e-mail et
  mot de passe, puis code reçu par e-mail exigé avant d'utiliser le compte ; numéro demandé et vérifié par SMS
  seulement quand il sert (agence, propriétaire, invitation) ; champ téléphone avec indicatif (+229) et chiffres
  uniquement ; mot de passe oublié par e-mail ou SMS ; changement d'e-mail par code ; menu et badges selon les
  rôles ; « Que souhaitez-vous faire ? » après une inscription directe ; notifications en haut de l'écran.
- **1.7 — Tests de bout en bout et revue de sécurité** ✅ : six parcours rejoués dans un vrai navigateur
  (Chromium) à chaque PR ; revue de sécurité ([`documentation/SECURITE.md`](../documentation/SECURITE.md)) avec
  plafonds d'envoi de SMS par compte et en-têtes de sécurité HTTP sur l'API et le site.
- À venir : version v0.1.0 (1.8), en attente de l'accord pour `main`.

### Phase 2 — Vérification (KYC)

- **2.1 — Stockage des fichiers privés** ✅ : envoi des pièces par l'API (8 Mo au maximum, type vérifié
  d'après le contenu, 30 envois par heure), rangement privé sans nom d'origine, lien de lecture valable
  5 minutes réservé au propriétaire ; décrit dans [`documentation/FICHIERS.md`](../documentation/FICHIERS.md).
- **2.2 — Données de vérification** ✅ : dossiers d'identité, de permis et d'agence avec leurs pièces, un seul
  dossier en attente à la fois, décision unique et motivée (jamais par le demandeur), historique conservé,
  statut déduit des dossiers, agence vérifiée à la validation ; règles protégées aussi par la base et décrites
  dans [`documentation/VERIFICATION.md`](../documentation/VERIFICATION.md).
- **2.3 — Vérification d'une personne** ✅ : routes de l'API pour envoyer sa pièce d'identité (carte, CIP ou
  passeport, avec selfie) et son permis (béninois ou international), suivre leur statut et voir le motif d'un
  refus ; date d'expiration de la pièce obligatoire. Les écrans du site viendront en 2.6.
- **2.4 — Vérification d'une agence** ✅ : le titulaire dépose le RCCM et l'IFU après sa propre pièce
  d'identité ; titulaire et gérant suivent l'état de la vérification ; l'agence n'est validée qu'une fois
  l'identité du titulaire vérifiée.
- **2.5 — Espace administrateur** ✅ : onglet « Vérifications » réservé aux administrateurs ; file des dossiers
  (les plus anciens d'abord), examen des pièces avec les points à contrôler, validation ou refus avec motif et
  message à la personne ; chaque consultation de pièces est inscrite au journal d'audit.
- **2.6 — Écrans de vérification** ✅ : page « Vérification de mon identité » (pièce d'identité et permis,
  selfie avec la caméra frontale, motif d'un refus), photos réduites dans le navigateur avant l'envoi pour
  économiser les données, état des pièces dans « Mon compte », envoi du RCCM et de l'IFU par le titulaire
  depuis la fiche de l'agence.
- **2.7 — Notification des décisions** ✅ : chaque validation ou refus est annoncé dans l'application (onglet
  « Notifications » avec le nombre de non lues) et par e-mail, avec le motif et un lien vers la page concernée.
  Les e-mails partent par une file d'envoi (BullMQ) : une panne du fournisseur ne bloque pas la décision et
  l'envoi est retenté. Parcours complet testé dans un navigateur : envoi des pièces, refus motivé, nouvel
  envoi, validation. Décrit dans [`documentation/NOTIFICATIONS.md`](../documentation/NOTIFICATIONS.md).
- **Phase 2 terminée sur `develop`.** À venir : versions v0.1.0 et v0.2.0, en attente de l'accord pour `main`.

### Phase 3 — Véhicules

- **3.1 — Données des véhicules** ✅ : annonce rattachée à un propriétaire ou à une agence, caractéristiques,
  ville et quartier, immatriculation privée, tarifs en francs CFA entiers (réductions semaine et mois, caution
  à part, option chauffeur), cycle de vie de l'annonce ; règles protégées aussi par la base et décrites dans
  [`documentation/VEHICULES.md`](../documentation/VEHICULES.md).
- **3.2 — Photos des annonces** ✅ : jusqu'à 15 photos par annonce (avant, arrière, côté et intérieur
  obligatoires), photo principale au choix, publiques seulement une fois l'annonce publiée et servies avec un
  cache long ; avant publication, visibles des seuls gestionnaires de l'annonce.
- **3.3 — API des annonces** ✅ : création d'un brouillon (propriétaire ou agence), liste de ses véhicules,
  modification, envoi en vérification (identité ou agence vérifiée, photos obligatoires), archivage ; une
  nouvelle immatriculation renvoie l'annonce en brouillon, à renvoyer avec des documents à jour.
- **3.4 — Documents du véhicule** ✅ : carte grise, assurance et visite technique (avec leurs dates
  d'expiration), procuration si la carte grise est à un autre nom, joints à l'envoi en vérification ;
  examinés par l'administration dans l'espace « Vérifications » ; validation = annonce publiée, refus =
  retour en brouillon avec le motif, propriétaire prévenu dans l'application et par e-mail.
- **3.5 — Écrans des annonces** ✅ : onglet « Mes véhicules » pour les propriétaires et carte « Véhicules »
  dans l'espace de l'agence ; formulaire avec aperçu du prix sur 1, 7 et 28 jours ; photos ajoutées vue par
  vue ; envoi pour vérification qui rappelle ce qui manque et reçoit les documents ; modification et
  archivage.
- **3.6 — Échéances des documents** ✅ : contrôle chaque matin ; rappel 30 jours avant l'échéance de
  l'assurance ou de la visite technique, suspension automatique de l'annonce à l'échéance ; documents à jour
  envoyés depuis la carte « Documents du véhicule », sans retirer l'annonce pendant l'examen, et
  republication d'une annonce suspendue dès leur validation.
- **3.7 — Tests et clôture** ✅ : parcours complet rejoué dans un navigateur (propriétaire vérifié, annonce,
  photos, documents, validation, publication, photo visible sans compte) ; documentation relue, sécurité des
  phases 2 et 3 décrite dans [`documentation/SECURITE.md`](../documentation/SECURITE.md).
- **Phase 3 terminée sur `develop`.** À venir : versions v0.1.0, v0.2.0 et v0.3.0, en attente de l'accord
  pour `main`.

### Phase 4 — Disponibilités et recherche

- **4.1 — Villes paramétrables** ✅ : liste des villes par pays (dix villes du Bénin au lancement), consultable
  sans compte ; chaque annonce est rattachée à une ville de la liste, choisie dans le formulaire ; les villes
  saisies sur les annonces existantes ont été reprises sans perte.
- **4.2 — Calendrier des véhicules** ✅ : durée de location minimale et maximale et préavis réglables par annonce
  (1 à 30 jours et 1 jour par défaut) ; périodes d'indisponibilité bloquées par le propriétaire ou l'agence,
  jamais chevauchantes (garanti par la base) ; disponibilités d'une annonce publiée consultables sans compte,
  sans les notes privées.
- **4.3 — Miniatures des photos** ✅ : à l'envoi, le navigateur crée une petite version de chaque photo (480 px,
  quelques dizaines de Ko) affichée dans les listes, pour économiser les données mobiles ; sans miniature, la
  photo en grand format est servie.
- **4.4 — Recherche publique (API)** ✅ : recherche sans compte par ville, dates, catégorie, boîte, places,
  chauffeur et budget ; seuls les véhicules libres et ouverts aux dates demandées, avec le prix total ; fiche
  publique de l'annonce (propriétaire en prénom et initiale avec son badge, jamais de plaque) ; décrit dans
  [`documentation/RECHERCHE.md`](../documentation/RECHERCHE.md).
- **4.5 — Écran du calendrier** ✅ : sur la page de chaque annonce, grille du mois pour bloquer des jours en deux
  clics (note privée facultative) et les débloquer, et réglage des durées de location et du préavis ; la
  maquette correspondante est retirée.
- **4.6 — Écrans publics** ✅ : sans compte, accueil avec recherche par ville et dates, page de résultats
  (filtres, tri, prix total des dates, propriétaire vérifié), fiche de l'annonce avec photos, conditions, dates
  déjà prises et calcul du prix ; la demande de réservation arrive en phase 5. Testé jusque dans le navigateur.
- **4.7 — Tests, mobile et clôture** ✅ : parcours du visiteur rejoué sur un téléphone simulé ; pages publiques
  légères (environ 180 Ko à la première visite, hors photos, plafond de 300 Ko vérifié par les tests),
  miniatures dans les listes et une seule grande photo sur la fiche ; documentation relue.
- **Phase 4 terminée sur `develop`.** À venir : versions v0.1.0 à v0.4.0, en attente de l’accord pour `main`.

### Phase 5 — Réservations

- **5.0 — Cas d'utilisation** ✅ : demande de réservation, réponse du propriétaire ou de l'agence, annulation
  et expiration, avec leurs erreurs et 33 critères d'acceptation qui serviront de tests
  ([`cas-utilisation/`](../documentation/cas-utilisation/)). Statuts d'une réservation et décisions de la
  phase dans [`RESERVATIONS.md`](../documentation/RESERVATIONS.md) : dates bloquées à l'acceptation, prix figé
  à la demande, paiement branché en phase 6.
- **5.1 — Modèle de données** ✅ : tables des réservations et de leur historique. Le prix est figé à la demande
  et la base vérifie qu'il se recalcule exactement. Une réservation acceptée bloque ses dates : la base refuse
  tout chevauchement avec une autre réservation ou une indisponibilité du propriétaire, et la recherche
  exclura ces dates sans code supplémentaire. Un locataire ne peut pas envoyer deux demandes pour les mêmes
  dates sur un même véhicule. Les réservations sont conservées (pièces financières). 12 tests en base.
- **5.2 — Demande de réservation (API)** ✅ : un locataire envoie une demande sur des dates libres. Il doit
  avoir un numéro, une pièce d’identité et (s’il conduit) un permis vérifiés ; l’API lui dit ce qui manque.
  Le prix est recalculé et figé par le serveur, la demande refusée si le prix a changé entre-temps. 5 demandes
  en attente au plus. Le propriétaire, ou le titulaire et les gérants de l’agence, sont prévenus dans
  l’application et par e-mail, avec 24 h pour répondre. Le locataire retrouve ses réservations ; la fiche
  publique indique si les dates sont libres. 13 tests de bout en bout. Écrans en tâche 5.7.
- **5.3 — Réponse du propriétaire ou de l’agence (API)** ✅ : le propriétaire, ou le titulaire et les gérants de
  l’agence, voient leurs demandes (les plus urgentes d’abord), le profil vérifié du locataire, la commission et
  le montant qui leur sera versé. Accepter bloque les dates, laisse 12 h au locataire pour payer et refuse
  automatiquement les autres demandes sur ces dates ; deux acceptations simultanées ne peuvent pas réussir
  toutes les deux. Refuser exige un motif. Le locataire est prévenu dans l’application et par e-mail.
  9 tests de bout en bout. Écrans en tâche 5.8.
- **5.4 — Expirations automatiques** ✅ : une demande sans réponse expire au bout de 24 h, une réservation
  acceptée mais non payée au bout de 12 h, et ses dates redeviennent libres. Chaque échéance part à l’heure
  exacte depuis une file de traitement, et un contrôle toutes les 15 minutes rattrape un éventuel oubli ; une
  échéance traitée deux fois ne change rien. Locataire et loueur sont prévenus. 8 tests de bout en bout.
- **5.5 — Annulation (API)** ✅ : le locataire retire sa demande ou annule sa réservation, avec un aperçu de ce
  qu’il récupère ; le loueur annule une réservation acceptée ou payée avec un motif. Les montants suivent la
  politique validée : tout est rendu jusqu’à 48 h avant le départ ou si le loueur annule, sinon 50 % du prix
  retenus (157 500 FCFA → 178 750 rendus, 70 875 versés au loueur). Ils sont enregistrés pour le module
  Paiements. Plus d’annulation après le départ. 10 tests de bout en bout.
- **5.6 — Chauffeurs d’agence (API)** ✅ : le titulaire ou un gérant invite ses chauffeurs, puis affecte l’un
  d’eux (permis vérifié) à chaque location avec chauffeur ; un chauffeur ne peut pas avoir deux missions en même
  temps, la base le garantit. Le chauffeur ne voit que ses missions : le véhicule et sa plaque, les dates, le lieu
  de remise, et le téléphone du locataire seulement une fois la réservation payée ; jamais un prix. Il est
  prévenu à chaque changement ; s’il quitte l’agence, ses missions sont libérées et l’agence est prévenue.
  7 tests de bout en bout.
- **5.7 — Écrans du locataire** ✅ : sur la fiche, « Demander à réserver » mène au récapitulatif (véhicule,
  dates, ce qu’il reste à vérifier, message au propriétaire, prix et caution). Un visiteur s’inscrit et revient
  automatiquement à sa réservation, dates et message conservés. « Mes réservations » montre chaque demande avec
  son statut et le temps restant ; le détail explique un refus ou une annulation ; l’annulation affiche ce qui
  sera rendu avant de confirmer. 18 tests d’écran, parcours dans le navigateur mis à jour.
- **5.8 — Écrans du propriétaire, de l’agence et du chauffeur** ✅ : « Demandes reçues » avec onglets (à traiter,
  paiement attendu, payées, toutes) et l’échéance de chacune ; détail avec le profil vérifié du locataire, les
  dates et le versement prévu ; accepter en un clic, refuser avec un motif, annuler avec ses conséquences,
  affecter un chauffeur. Le chauffeur voit ses missions, jamais un montant. Les jours réservés apparaissent dans
  le calendrier du véhicule. 15 tests d’écran.
- **5.9 — Tests, parcours et clôture** ✅ : parcours de réservation rejoué dans le navigateur (inscription depuis
  la fiche, vérifications, demande, acceptation, annulation, retrait). Il a révélé et fait corriger deux défauts :
  l’envoi du code SMS depuis le récapitulatif perdait les dates, et le menu débordait sur téléphone. Critères
  d’acceptation cochés, revue de sécurité des réservations.
- **Phase 5 terminée sur `develop`.** À venir : version v0.5.0, en attente de l’accord pour `main`.

### Phase 6 — Paiements

- **6.0 — Cas d’utilisation** ✅ : paiement, remboursement, versement et compte de versement, avec leurs critères
  d’acceptation ([`PAIEMENTS.md`](../documentation/PAIEMENTS.md)). Agrégateur **FeexPay** (MTN, Moov, Celtiis et
  carte) ; qui paie les frais, taux, plafonds et délais se règlent sans code.
- **6.1 — Modèle de données** ✅ : paiements, virements (remboursements et versements), comptes de versement et
  journal des mouvements ; la base garantit un seul paiement qui confirme une réservation et un seul compte en
  service par bénéficiaire. 9 tests en base.
- **6.2 — Agrégateur** ✅ : FeexPay derrière une interface, avec un simulateur pour le développement et les tests
  (mêmes numéros de test que FeexPay) ; messages de FeexPay vérifiés par leur signature et traités une seule fois.
- **6.3 — Paiement d’une réservation (API)** ✅ : Mobile Money ou carte, une seule tentative à la fois, état
  toujours redemandé à FeexPay ; la réservation passe « confirmée ». Un paiement arrivé trop tard ou en double
  est remboursé automatiquement. 9 tests de bout en bout.
- **6.4 — Remboursements** ✅ : remboursement créé avec l’annulation, vers le numéro qui a payé ; file des
  virements avec nouveaux essais, attente quand le solde de FeexPay manque, et « À corriger » quand le numéro est
  refusé. 8 tests de bout en bout.
- **6.5 — Compte de versement et versements** ✅ : le propriétaire ou le titulaire de l’agence enregistre son
  compte Mobile Money avec un code SMS reçu sur son numéro vérifié ; 24 h d’attente après un changement. Versements
  calculés par le serveur (commission, dette éventuelle, frais). 7 tests de bout en bout.
- **6.6 — Écrans du locataire** ✅ : page de paiement (réseau, numéro prérempli, montant, délai), attente de la
  validation sur le téléphone, confirmation ou échec expliqué, suivi d’un remboursement. 6 tests d’écran.
- **6.7 — Écrans du propriétaire et de l’agence** ✅ : page « Versements » (totaux, historique avec commission et
  frais) et enregistrement du compte de versement. 3 tests d’écran.
- **6.8 — Tests, parcours et clôture** ✅ : parcours de paiement rejoué dans le navigateur (Mobile Money, carte,
  annulation tardive, remboursement et versement). La plaque et les numéros ne sont donnés qu’une fois la
  réservation payée. Critères cochés, revue de sécurité des paiements.
- **Phase 6 terminée sur `develop`.** À venir : version v0.6.0, en attente de l’accord pour `main`.

### Phase 7 — Contrats et états des lieux

- **7.0 — Cas d’utilisation** ✅ : contrat, état des lieux de départ, état des lieux de retour et caution, avec
  leurs critères d’acceptation ([`ETATS_DES_LIEUX.md`](../documentation/ETATS_DES_LIEUX.md)).
- **7.1 — Modèle de données** ✅ : contrats, états des lieux, photos, dégâts et historique ; la base garantit une
  retenue jamais supérieure à la caution et une photo par vue obligatoire.
- **7.2 — Contrat (API)** ✅ : contrat produit à partir d’un modèle versionné, figé juste après le paiement avec son
  empreinte SHA-256, consultable par les parties et téléchargeable en PDF ; le chauffeur le voit sans montant.
- **7.3 — État des lieux de départ (API)** ✅ : 8 photos horodatées par le serveur, relevés et dégâts ; le
  locataire signe dans son compte ou par un code SMS sur le téléphone du loueur. Sa signature démarre la location
  et déclenche le versement au loueur. Véhicule non remis déclarable à midi le jour du départ.
- **7.4 — État des lieux de retour (API)** ✅ : comparaison avec le départ, retenue sur la caution avec motif et
  justificatif ; le locataire accepte ou conteste sous 48 h (acceptation tacite ensuite, rappel 24 h avant) ;
  caution rendue d’office 48 h après la fin sans état des lieux. Un seul règlement même si une réponse et un délai
  arrivent ensemble.
- **7.5 — Écrans du contrat** ✅ : projet de contrat avant d’accepter et de payer, contrat accepté par les deux
  parties sur la réservation, avec son PDF.
- **7.6 — Écrans de l’état des lieux de départ** ✅ : prise des photos au téléphone vue par vue, relevés et dégâts,
  signature du locataire dans l’application ou par code SMS.
- **7.7 — Écrans du retour et de la caution** ✅ : photos comparées au départ, kilomètres parcourus, retenue
  demandée, ce qui sera rendu au locataire, acceptation ou contestation.
- **7.8 — Tests, parcours et clôture** ✅ : parcours complet rejoué dans le navigateur (contrat, départ avec une
  différence puis une signature par code, retour avec une retenue acceptée). Critères cochés, revue de sécurité
  des contrats et états des lieux.
- **Phase 7 terminée sur `develop`.** À venir : version v0.7.0, en attente de l’accord pour `main`.

### Phase 8 — Avis et notifications

- **8.0 — Cas d’utilisation** ✅ : laisser un avis, consulter les avis, signaler un avis, rappels et choix des
  e-mails, avec leurs critères d’acceptation et les décisions ([`AVIS.md`](../documentation/AVIS.md)).
- **8.1 — Modèle de données** ✅ : avis (une note générale et trois critères par côté), signalements, rappels
  envoyés et e-mails coupés par famille.
- **8.2 — Avis (API)** ✅ : avis croisés dans les 14 jours après une location terminée, publiés à l’aveugle (les
  deux ensemble, ou l’avis seul à la fin du délai), coordonnées et liens refusés dans un commentaire ; invitation
  à la fin de la location et rappel au 7e jour ; moyennes à partir de 3 avis.
- **8.3 — Profils publics et signalement (API)** ✅ : note sur les annonces, profils publics des propriétaires et
  des agences vérifiées sans coordonnées, avis sur un locataire réservés à ses loueurs, signalement avec motif
  (un par compte, 20 par heure au plus).
- **8.4 — Notifications (API)** ✅ : rappels de réponse, de paiement, de départ et de retour (heure du Bénin, une
  seule fois par échéance), e-mails mis en forme avec un bouton, familles « rappels » et « avis » désactivables
  depuis le compte ou par un lien signé. Aucun SMS.
- **8.5 — Écrans pour laisser un avis** ✅ : notes en étoiles et commentaire, pour le locataire et le loueur, et
  l’avancement sur la réservation.
- **8.6 — Écrans des avis** ✅ : note et avis sur la fiche de l’annonce et dans la recherche, profils publics,
  avis sur le locataire pour le loueur, « Mes avis » et signalement.
- **8.7 — Écrans des notifications** ✅ : choix des e-mails dans le compte et désinscription en un clic.
- **8.8 — Tests, parcours et clôture** ✅ : parcours rejoué dans le navigateur (avis des deux côtés, publication,
  profil public, signalement, désinscription). Critères cochés, revue de sécurité des avis et notifications.
- **Phase 8 terminée sur `develop`.** À venir : version v0.8.0, en attente de l’accord pour `main`.

### Phase 9 — Administration et litiges

- **9.0 — Cas d’utilisation** ✅ : ouvrir et suivre un litige, trancher, tableau de bord, avis signalés,
  versements et paiements, comptes, annonces, villes et journal, avec les décisions
  ([`ADMINISTRATION.md`](../documentation/ADMINISTRATION.md)).
- **9.1 — Modèle de données** ✅ : litiges, messages et pièces, décisions, paiements mis de côté, motifs de
  suspension et mouvements d’un remboursement décidé.
- **9.2 — Litiges (API)** ✅ : ouverture pendant la location et 7 jours après (locataire absent pour le loueur,
  retenue contestée automatique), un litige à la fois, argent concerné bloqué, passage en analyse sans réponse
  sous 48 h, retrait, décision qui partage la caution et peut rembourser une part du prix.
- **9.3 — Administration (API)** ✅ : tableau de bord, avis signalés, virements à relancer, paiements au montant
  inattendu mis de côté puis remboursés, comptes et annonces suspendus avec un motif, villes, réglages en lecture
  seule et journal d’audit filtré.
- **9.4 — Écrans des litiges pour les parties** ✅ : signaler un problème depuis la réservation, suivre, échanger
  avec des photos ou des PDF, lire la décision.
- **9.5 — Tableau de bord et litiges de l’opératrice** ✅ : files à traiter et chiffres du mois, dossier complet,
  calcul des montants puis décision.
- **9.6 — Avis signalés et argent** ✅ : conserver, masquer un passage ou l’avis, rétablir ; relances,
  remboursements des paiements mis de côté, soldes négatifs.
- **9.7 — Comptes, annonces, villes, réglages et journal** ✅ : recherche et fiche d’un compte, suspensions,
  villes ordonnées, réglages et journal en lecture seule.
- **9.8 — Tests, parcours et clôture** ✅ : parcours rejoué dans le navigateur (litige ouvert, réponse, décision,
  journal, compte, suspension d’une annonce, avis masqué). Critères cochés, revue de sécurité de l’administration
  et des litiges.
- **Phase 9 terminée sur `develop`.** À venir : version v0.9.0, en attente de l’accord pour `main`.

### Phase 10 — Pré-production

- **10.0 — Décisions et plan** ✅ : un VPS en France avec Docker Compose, recette sur le même serveur, Brevo,
  BulkGate, bêta fermée à Cotonou, durées de conservation ([`MISE_EN_PRODUCTION.md`](../documentation/MISE_EN_PRODUCTION.md)).
- **10.1 — Images et pile de production** ✅ : images de l’API, des migrations et du site, Caddy, PostgreSQL,
  Redis, migrations au démarrage, pile lancée en local et en CI.
- **10.2 — Fournisseurs réels** ✅ : e-mails par Brevo, SMS par BulkGate, testés sans envoi réel.
- **10.3 — Durcissement** ✅ : politique de contenu, limites de débit par visiteur au serveur frontal, proxy et
  cookies, revue des dépendances et des images.
- **10.4 — Données personnelles** ✅ : copie des données, suppression du compte par anonymisation, purges
  nocturnes selon les durées de conservation.
- **10.5 — Bêta fermée** ✅ : inscription sur code d’invitation, y compris par Google, pages non indexées.
- **10.6 — Écrans** ✅ : code d’invitation, codes de l’opératrice, « Mes données », pages légales, bandeau bêta.
- **10.7 — Surveillance et sauvegardes** ✅ : journaux JSON, Sentry, alertes de l’opératrice, sauvegardes
  chiffrées vers un second stockage et restauration vérifiée.
- **10.8 — Performances** ✅ : API à 42 ms au 95e centile à 50 requêtes par seconde, cache des pages publiques,
  photos d’annonce allégées, fiche affichée en 2,4 s en 4G lente ; score Lighthouse à la limite de 90
  ([`PERFORMANCES.md`](../documentation/PERFORMANCES.md)).
- **10.9 — Livraison et ouverture** 🟡 : serveur frontal commun à la production et à la recette, déploiement par
  la CI avec retour arrière automatique, guide d’exploitation ([`EXPLOITATION.md`](../documentation/EXPLOITATION.md)).
  Restent, avec votre accord : le serveur et les réglages GitHub, l’ouverture de la bêta, la version v0.10.0.

Figma figé en l'état (quota de la formule gratuite) : l'interface continue sans Figma, à partir des jetons
et des composants du code, contrôlés sur `/design-system` et par captures d'écran.

### Maquettes des écrans

- **25 écrans des phases 4 à 9** sur `/maquettes` (en développement uniquement) : recherche, fiche véhicule,
  demande de réservation, paiement Mobile Money ou carte, contrat, état des lieux (prise de photos et
  signature), avis, litiges, espace de l'agence (tableau de bord, demandes, calendrier avec règles de
  location, versements, missions du chauffeur) et administration (tableau de bord, litiges, journal d'audit).
- Construits avec les jetons et composants du design system, données fictives, mobile d'abord, vérifiés par
  captures sur téléphone et ordinateur. Chaque phase les transforme en vraies pages.
- **Règles métier validées** (décrites dans [`RESERVATIONS.md`](../documentation/RESERVATIONS.md) et
  [`PAIEMENTS.md`](../documentation/PAIEMENTS.md)) : paiement sous 12 h après l'accord du propriétaire,
  réponse du propriétaire sous 24 h, caution payée avec la location et conservée par Dohoun jusqu'à l'état
  des lieux de retour, annulation gratuite jusqu'à 48 h avant le départ (ensuite 50 % du prix retenu),
  commission de 10 % sans frais pour le locataire, avis publiés des deux côtés en même temps ou 14 jours
  après la fin de la location.
- Annulation tardive (moins de 48 h avant le départ) : les 50 % retenus vont au propriétaire ou à
  l'agence, moins la commission de 10 % (décision du 30 novembre 2026, PR #53).
- **Maquettes restantes** (PR #48), 38 écrans au total : attente de confirmation Mobile Money et paiement
  non abouti, demande refusée, annulation avec calcul du remboursement, état des lieux de retour (comparaison
  avant/après, retenue sur la caution acceptée ou contestée), tableau de bord du propriétaire particulier,
  équipe de l'agence, avis signalés, versements en échec, réglages (commission, délais, villes), états vides
  et erreurs, aide et conditions d'utilisation (texte de travail à faire relire par un juriste).
