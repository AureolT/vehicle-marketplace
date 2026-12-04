# Mise en production et bêta fermée (phase 10)

La phase 10 prépare Dohoun à recevoir de vrais utilisateurs : un serveur, de vrais fournisseurs d'e-mails
et de SMS, le durcissement prévu par la revue de sécurité, les droits sur les données personnelles, la
surveillance, les sauvegardes et les performances. Elle se termine par une **bêta fermée à Cotonou** :
des propriétaires, des agences et des locataires invités, avec de vrais paiements. Parcours détaillés,
erreurs et critères d'acceptation :
[CU-BETA-01 S'inscrire avec une invitation](cas-utilisation/CU-BETA-01-invitation.md),
[CU-DON-01 Mes données : copie et suppression du compte](cas-utilisation/CU-DON-01-mes-donnees.md).

```mermaid
flowchart LR
    V[Navigateur] -- HTTPS --> C[Caddy<br/>certificats, limites de débit]
    C --> S[Site Next.js]
    S -- "/api (réseau interne)" --> A[API NestJS<br/>et tâches planifiées]
    A --> P[(PostgreSQL)]
    A --> R[(Redis)]
    A --> O[(Stockage objet S3<br/>de l'hébergeur)]
    A --> F[FeexPay]
    A --> B[Brevo<br/>e-mails]
    A --> M[Agrégateur SMS]
    P -. "sauvegardes chiffrées" .-> O2[(Second stockage)]
```

## Décisions (4 décembre 2026)

| Sujet | Décision |
| --- | --- |
| Hébergement | **Un serveur privé virtuel (VPS) en France**, avec Docker Compose. Il donne l'**adresse IP fixe** que FeexPay exige pour les virements. Taille de départ : 4 vCPU, 8 Go de mémoire, 80 Go de disque. Fournisseur proposé : OVHcloud ou Scaleway (centres en France, support en français, stockage objet compatible S3) ; le choix final et la commande vous reviennent |
| Services sur le serveur | Caddy (HTTPS automatique), le site Next.js, l'API NestJS (avec ses tâches planifiées BullMQ, comme aujourd'hui), PostgreSQL 17 et Redis 7.4, chacun dans son conteneur, avec des volumes nommés. Seul Caddy écoute sur Internet (ports 80 et 443) |
| Fichiers | **Stockage objet S3 de l'hébergeur** (bucket privé) plutôt que RustFS sur le serveur : les photos et les documents ne dépendent pas du disque du VPS. Le code parle déjà S3 ; RustFS reste pour le développement |
| Adresse publique | Un seul domaine pour le site ; l'API n'est pas exposée à part (le site lui transmet `/api`, déjà le cas). Domaine à fournir (par exemple `dohoun.bj` ou `dohoun.com`) ; `www` redirigé vers le domaine nu |
| Recette | Un environnement de recette sur le **même serveur**, sous `recette.<domaine>`, avec ses propres base, Redis, bucket et l'**API de recette de FeexPay** ; e-mails et SMS réels limités aux adresses de l'équipe. Il reçoit `develop` ; la production reçoit `main` |
| Livraison | La CI construit les images (API, site), les publie dans le registre GitHub (`ghcr.io`) et déploie par SSH : la recette à chaque fusion sur `develop`, la production sur un **tag de version publié sur `main`**, donc seulement avec votre accord. Les migrations Prisma s'appliquent au démarrage, avant l'API ; retour arrière par le tag précédent |
| E-mails | **Brevo** (API transactionnelle, données dans l'UE). Expéditeur `Dohoun <notifications@<domaine>>`, réponses vers une adresse de contact. Domaine authentifié par **SPF, DKIM et DMARC** (DMARC d'abord en `p=none`, puis `quarantine`). Les rebonds définitifs sont journalisés |
| SMS | **BulkGate**, retenu en 10.2 après comparaison avec SMS.to et CommPeak ([`NOTIFICATIONS.md`](NOTIFICATIONS.md#fournisseurs-e-mails-et-sms)) : seul prix public par opérateur pour le Bénin, prépayé sans engagement. Expéditeur alphanumérique **« Dohoun »** à faire enregistrer au plus tôt : l'accord de l'opérateur prend **environ 4 semaines**. Livraison vers Celtiis à confirmer avec BulkGate |
| Politique de contenu | Scripts du site seulement (`'self' 'unsafe-inline'`), connexions limitées au site, images au site et au stockage. Les **nonces**, prévus d'abord, bloquent les pages pré-rendues de Next.js : écartés en 10.3 ([`SECURITE.md`](SECURITE.md#politique-de-contenu-csp)) |
| Limites de débit | Au serveur frontal, **par adresse du visiteur** (module `rate_limit` de Caddy) : recherche et fiches publiques, inscription et connexion en plus des limites déjà dans l'API. Une limite dans l'API verrait le site Next.js comme un seul client |
| Proxy et cookies | `TRUST_PROXY=1` (Caddy devant le site, le site devant l'API) ; cookies `Secure` (déjà en production) ; HSTS déjà envoyé |
| Secrets | Fichiers d'environnement sur le serveur seulement, lisibles par root ; jamais dans le dépôt ni dans les images. Liste des secrets et procédure de rotation dans le guide d'exploitation. Clés de production FeexPay, Brevo et SMS distinctes de celles de la recette |
| Données personnelles | Cadre : **Code du numérique du Bénin** (loi n° 2017-20, livre V), autorité : **APDP**. Page de confidentialité, copie des données et suppression du compte depuis l'espace compte (CU-DON-01), durées de conservation ci-dessous. Déclaration auprès de l'APDP et relecture par un juriste avant l'ouverture |
| Bêta fermée | Inscription réservée aux personnes qui ont un **code d'invitation** créé par l'opératrice (CU-BETA-01, [`BETA.md`](BETA.md)), y compris par Google. Les invitations d'agence (gérant, chauffeur) suffisent. Pages publiques visibles mais **non indexées** (`noindex`) ; bandeau « Bêta » avec une adresse de contact. Interrupteur `BETA_INVITE_ONLY` : à `false`, l'inscription s'ouvre à tous sans déploiement de code |
| Surveillance | Journaux JSON structurés (sans données personnelles), **suivi des erreurs Sentry** (région UE, sans données personnelles) pour l'API et le site, **surveillance externe** de `/api/v1/health` et de la page d'accueil chaque minute, alerte par e-mail et SMS à l'équipe. Alerte de l'opératrice par e-mail quand une file du tableau de bord est en retard |
| Sauvegardes | PostgreSQL toutes les **6 heures**, chiffrées (restic), envoyées vers un **second stockage** (autre région ou autre fournisseur) ; 7 jours de sauvegardes toutes les 6 heures, 30 sauvegardes quotidiennes, 12 mensuelles. Bucket des fichiers répliqué chaque nuit. **Restauration testée** sur la recette avant l'ouverture, puis chaque mois |
| Performances | Cibles : recherche et fiche d'un véhicule en moins de **300 ms** au 95e centile côté API à 50 requêtes par seconde ; sur un téléphone moyen en 4G, page affichée (LCP) en moins de **2,5 s** et score Lighthouse mobile d'au moins 90 sur l'accueil, la recherche et une fiche. Tests de charge avec k6 sur la recette |
| Pages légales | Conditions d'utilisation (`/conditions`), confidentialité (`/confidentialite`), mentions légales (`/mentions-legales`) et aide (`/aide`), reprises des maquettes et liées en pied de page. Ce sont des **textes de travail à faire relire par un juriste** ; l'éditeur et l'hébergeur restent à compléter dans les mentions légales |
| Version | La phase se clôt par **v0.10.0** ; l'ouverture de la bêta suit la publication sur `main` des versions v0.1.0 à v0.10.0, avec votre accord |

## Durées de conservation (proposées, à valider par un juriste)

Appliquées chaque nuit par l'API depuis la tâche 10.4 : [`DONNEES_PERSONNELLES.md`](DONNEES_PERSONNELLES.md).
Les contrats restent tels quels (empreinte SHA-256) pendant 10 ans : point à confirmer avec le juriste.

| Données | Conservation |
| --- | --- |
| Compte actif | Tant que le compte existe |
| Compte supprimé | Données d'identité effacées ou anonymisées sous **30 jours** ; nom remplacé par « Ancien membre » dans les avis et échanges qui restent visibles des autres parties |
| Pièces d'identité, selfie et permis | Tant que le compte existe ; effacés **30 jours** après la suppression du compte ou un refus définitif |
| Réservations, paiements, virements, contrats | **10 ans** (pièces comptables, droit OHADA), sous forme anonymisée pour l'utilisateur quand le compte est supprimé |
| Photos des états des lieux | **1 an** après la fin de la location, ou 1 an après la décision d'un litige sur la réservation |
| Messages et pièces d'un litige | **1 an** après la décision ou le retrait |
| Journal d'audit et journaux de sécurité | **1 an** ; les entrées liées à de l'argent suivent les pièces comptables |
| Sessions et codes à usage unique | Effacés à expiration (déjà le cas) |
| Sauvegardes | 12 mois au plus ; une donnée effacée disparaît des sauvegardes à leur rotation |

## À faire de votre côté (délais longs)

| Démarche | Pourquoi | Quand |
| --- | --- | --- |
| Nom de domaine | Adresse du site, e-mails authentifiés, certificats | Avant la tâche 10.2 |
| Commande du VPS et du stockage objet | Hébergement, adresse IP fixe pour FeexPay | Avant la tâche 10.9 (la recette peut être montée dès 10.1) |
| Compte Brevo et authentification du domaine | Envoi des e-mails | Avant la tâche 10.2 |
| Compte BulkGate, enregistrement de l'expéditeur « Dohoun », question sur Celtiis | Livraison vers MTN (expéditeur enregistré obligatoire) | **Maintenant** : environ 4 semaines |
| Activation de la production chez FeexPay | Clés de production, virements (adresse IP du serveur), carte | Dès que l'adresse IP du VPS est connue |
| Compte Sentry (région UE) et service de surveillance | Erreurs et alertes ([`SURVEILLANCE.md`](SURVEILLANCE.md)) | Avant la tâche 10.9 (le code est prêt, désactivé sans DSN ni signaux) |
| Second stockage pour les sauvegardes | Copies chiffrées hors de l'hébergeur principal ([`SAUVEGARDES.md`](SAUVEGARDES.md)) | Avant la tâche 10.9 |
| Relecture par un juriste | Conditions, confidentialité, contrat de location, durées de conservation | Avant l'ouverture de la bêta |
| Déclaration à l'APDP | Traitement de données personnelles, dont des pièces d'identité | Avant l'ouverture de la bêta |
| Accord pour publier v0.1.0 à v0.10.0 sur `main` | La production se déploie depuis `main` | Avant l'ouverture de la bêta |

## Risques

- **Expéditeur SMS non enregistré à temps** : la vérification du numéro et la signature par code SMS des
  états des lieux en dépendent. Commencer l'enregistrement dès le choix du fournisseur ; si l'accord tarde,
  la bêta démarre seulement avec la signature dans l'application.
- **Activation FeexPay** (virements, carte) : dépend de leurs vérifications ; la carte peut rester coupée
  (`PAYMENT_CARD_ENABLED=false`) au début de la bêta.
- **Un seul serveur** : une panne arrête le service. Accepté pour la bêta ; sauvegardes hors du serveur et
  procédure de reconstruction documentée et testée.

## Tâches

| Tâche | Contenu |
| --- | --- |
| 10.0 | Décisions, cas d'utilisation et plan (ce document) |
| 10.1 | Images Docker de l'API et du site, pile de production (Caddy, PostgreSQL, Redis, stockage S3), migrations au démarrage, pile complète lancée en local |
| 10.2 | Fournisseurs réels : e-mails par Brevo, SMS par l'agrégateur retenu après comparaison, SPF, DKIM et DMARC ; tests sans envoi réel |
| 10.3 | Durcissement : politique de contenu, limites de débit au serveur frontal, proxy et cookies, secrets, revue des dépendances et des images |
| 10.4 | Données personnelles côté API : copie des données, suppression du compte (anonymisation), durées de conservation et purges planifiées |
| 10.5 | Bêta fermée côté API : codes d'invitation, inscription par e-mail et par Google réservée aux invités, pages non indexées |
| 10.6 | Écrans : code d'invitation à l'inscription, codes de l'opératrice, « Mes données », pages légales, bandeau bêta |
| 10.7 | Surveillance et sauvegardes : journaux structurés, suivi des erreurs, surveillance externe, alertes, sauvegardes chiffrées et restauration testée ([`SURVEILLANCE.md`](SURVEILLANCE.md), [`SAUVEGARDES.md`](SAUVEGARDES.md)) |
| 10.8 | Performances : tests de charge, budgets du site sur mobile, index et cache des pages publiques ([`PERFORMANCES.md`](PERFORMANCES.md)) |
| 10.9 | Livraison et ouverture : déploiement continu de la recette, production sur tag, guide d'exploitation, ouverture de la bêta, clôture (v0.10.0) ([`EXPLOITATION.md`](EXPLOITATION.md)) |
