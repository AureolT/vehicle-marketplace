# Sécurité

Revue de sécurité de la phase 1 (comptes, authentification, agences), faite le 28 novembre 2026.
Chaque point indique l'état constaté, la correction apportée le cas échéant, et ce qui reste à faire avant
la mise en ligne. Les règles détaillées sont dans [`AUTHENTIFICATION.md`](AUTHENTIFICATION.md) et
[`AGENCES.md`](AGENCES.md).

## Synthèse

| Domaine | État | Corrigé pendant la revue |
|---|---|---|
| Authentification et sessions | ✅ | — |
| Codes à usage unique (e-mail, SMS) | ✅ | Plafond de 10 codes par heure et par compte |
| Pompage de SMS | ✅ | Plafonds par compte (codes) et par utilisateur (30 invitations par jour) |
| Droits et rôles | ✅ | — |
| Énumération de comptes | ⚠️ accepté | — |
| En-têtes HTTP | ✅ | Helmet sur l'API, en-têtes de sécurité et politique de contenu (CSP) sur le site |
| Validation des entrées | ✅ | — |
| Erreurs et journaux | ✅ | — |
| Secrets et configuration | ✅ | — |
| Réservations (phase 5) | ✅ | — |
| Paiements et versements (phase 6) | ✅ | Plaque et numéros donnés seulement après le paiement |
| Contrats et états des lieux (phase 7) | ✅ | — |
| Avis et notifications (phase 8) | ✅ | Commentaires et profils publics sans coordonnées |
| Administration et litiges (phase 9) | ✅ | — |
| Données personnelles (phase 10) | ✅ | Purge du journal d'audit : entrées sans cible comprises |
| Bêta fermée (phase 10) | ✅ | Dispense par invitation d'agence : aussi secrète que le numéro invité (risque accepté) |
| Dépendances | ✅ | `pnpm audit --prod` : aucune faille connue (revue du 3 décembre 2026) |
| Avant la mise en ligne | 🔜 | Voir la dernière section |

## Authentification et sessions

- Mots de passe hachés avec **argon2id** (paramètres OWASP), 8 à 128 caractères ; temps de calcul
  identique que le compte existe ou non.
- Session : jeton aléatoire de 256 bits, **stocké en base sous forme d'empreinte SHA-256** (une fuite de la
  base ne donne aucune session) ; cookie `dohoun_session` `HttpOnly`, `SameSite=Lax`, `Secure` en
  production ; durée 30 jours ; révocation à la déconnexion, à la réinitialisation du mot de passe, au
  changement de mot de passe (autres appareils) et à la suspension.
- Aucune session n'est ouverte, ni acceptée, tant que l'adresse e-mail n'est pas confirmée.
- Toutes les routes sont privées par défaut (garde global) ; seules les routes marquées `@Public()` sont
  ouvertes. Le test e2e « OpenAPI » vérifie que chaque route est documentée.
- Requêtes forgées depuis un autre site (CSRF) : le navigateur ne parle qu'au site, qui relaie l'API sur la
  même origine ; `SameSite=Lax` empêche l'envoi du cookie par un formulaire `POST` venant d'ailleurs, et
  l'API n'accepte que du JSON. Pas de CORS ouvert.
- Connexion Google : code d'autorisation avec PKCE, `state` lié au navigateur, `nonce`, réponse
  utilisable une seule fois ; pas de rattachement automatique à un compte actif de même adresse.
- Redirections après connexion : seules les adresses du site sont acceptées (pas de `//autre-site`).

## Codes à usage unique

- 6 chiffres tirés au hasard (générateur cryptographique), valables 10 minutes, 5 essais, usage unique,
  propres à un canal et à un usage ; stockés sous forme d'empreinte **HMAC-SHA256** (clé `OTP_SECRET`).
- Limites (Redis) : 60 secondes entre deux envois, 5 codes par heure et par destinataire, **10 par heure et
  par compte**, 20 par heure et par adresse IP.

## Pompage de SMS

Chaque SMS est payant : un attaquant pourrait en faire envoyer en masse vers des numéros surtaxés.

| Envoi | Limites |
|---|---|
| Vérification du numéro, transfert de titularité, mot de passe oublié | destinataire, compte, IP |
| Invitations d'agence | 20 par jour et par agence, **30 par jour et par utilisateur** |
| Inscription | 10 par heure et par IP (e-mail seulement, aucun SMS) |

Le numéro n'est demandé qu'aux comptes dont l'e-mail est confirmé, et seulement quand il sert.

## Droits et rôles

- Rôles du compte (`RENTER`, `OWNER`, `ADMIN`) et d'agence (`OWNER`, `MANAGER`, `DRIVER`) **attribués par le
  serveur** ; aucun champ de rôle n'est accepté dans les requêtes (testé).
- Agence : un non-membre reçoit 404 (l'existence n'est pas révélée) ; actions réservées au titulaire
  vérifiées sur chaque route ; un seul titulaire garanti par un index unique en base.
- Administration : rôle `ADMIN` exigé ; le premier administrateur se crée uniquement en ligne de commande.
- Les réponses ne contiennent jamais d'empreinte de mot de passe ni de jeton.

## Énumération de comptes (risque accepté)

- Les demandes de code (mot de passe oublié, renvoi de confirmation) répondent toujours la même chose.
- La connexion renvoie le même message pour un mauvais mot de passe et un compte inconnu.
- **L'inscription signale une adresse déjà utilisée (409)**, comme tout formulaire classique : ce choix
  facilite la vie des utilisateurs. Il est compensé par la limite de 10 inscriptions par heure et par IP.
- L'ajout d'un numéro signale un numéro déjà utilisé, mais seulement à un compte connecté, et sous les
  limites d'envoi de codes.

## En-têtes HTTP

- **API** (Helmet) : `X-Content-Type-Options: nosniff`, `X-Frame-Options`, `Referrer-Policy:
  no-referrer`, `Strict-Transport-Security`, `Cross-Origin-Resource-Policy: same-origin` ; pas de
  `X-Powered-By`. La politique de contenu (CSP) est portée par le site : l'API ne sert que du JSON.
- **Site** (`next.config.ts`) : `X-Frame-Options: DENY`, `X-Content-Type-Options`, `Referrer-Policy`,
  `Permissions-Policy` (caméra, micro, position et paiement désactivés), `Strict-Transport-Security` ;
  pas de `X-Powered-By`.
- Vérifiés par les tests e2e de l'API et par les tests du navigateur.

## Politique de contenu (CSP)

Posée sur chaque page par `frontend/src/proxy.ts` (construite par `src/lib/csp.ts`, testée), pas sur `/api` :

```
default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';
img-src 'self' blob: data: <FILES_ORIGIN>; font-src 'self'; connect-src 'self'; media-src 'none';
object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
```

- **Scripts** : seulement ceux du site ; aucun domaine tiers, pas d'`eval` (permis en développement
  seulement, pour le rechargement à chaud). `'unsafe-inline'` reste nécessaire : les pages sont des
  coquilles pré-rendues (`cacheComponents`) dont les petits scripts en ligne de Next.js transportent les
  données de la page. Des nonces bloquaient tous les scripts (une page pré-rendue ne peut pas porter le
  nonce de chaque requête) et l'intégrité des sous-ressources (SRI) seule ne couvre pas ces scripts en ligne.
  Essais faits sur la pile locale en 10.3. La protection contre l'injection repose donc sur l'échappement
  de React (pas de `dangerouslySetInnerHTML` avec des données des utilisateurs) et sur les autres directives :
  `connect-src 'self'` empêche d'envoyer des données ailleurs, `form-action` et `base-uri` ferment les
  détournements de formulaires et de liens.
- **Images** : le site, `blob:` (aperçus avant envoi), `data:` et l'origine des liens signés du stockage
  (`FILES_ORIGIN`, lue au démarrage du site ; ignorée si elle n'est pas une URL http(s)).
- **Paiement** : la page de paiement FeexPay s'ouvre par une redirection de premier niveau, que la CSP ne
  restreint pas ; aucun cadre n'est utilisé.
- Vérifiée sur la pile locale : aucune violation sur l'accueil, la recherche, la connexion, l'inscription, le
  mot de passe oublié et le compte, pages hydratées. La CI contrôle la présence de l'en-tête à travers Caddy.

## Limites de débit au serveur frontal

Caddy, le serveur frontal commun à la production et à la recette (module `caddy-ratelimit`, image
`devops/deployment/caddy`, réglages `devops/deployment/edge/Caddyfile`, zones distinctes pour chaque site),
limite **par adresse du visiteur**, sur une
fenêtre glissante d'une minute, en plus des limites de l'API par compte et par adresse :

| Zone | Chemins | Requêtes par minute |
|---|---|---|
| `auth` | `/api/v1/auth/*` (connexion, inscription, codes) | 60 |
| `api` | `/api/*` | 600 |
| `pages` | tout sauf `/api`, `/_next/static`, `/_next/image` et l'icône | 600 |

- Au-delà : `429` avec `Retry-After` (vérifié sur la pile locale : 61ᵉ requête d'authentification refusée,
  pages toujours servies).
- Limites larges à dessein : au Bénin, les opérateurs mobiles partagent une adresse publique entre de
  nombreux abonnés (NAT). Elles arrêtent les robots et les rafales, pas un usage normal ; à ajuster avec les
  journaux de la bêta.
- C'est ici que la recherche et les fiches publiques sont limitées : l'API voit le serveur Next.js comme un
  seul client.

## Validation des entrées

- Toutes les entrées passent par des schémas Zod (corps, paramètres, requêtes) ; les champs inconnus sont
  ignorés ; e-mail normalisé en minuscules ; téléphone en chiffres uniquement, vérifié selon le pays puis
  enregistré en E.164 ; contraintes `CHECK` en base en dernier rempart.
- Taille des corps limitée par Express (100 Ko par défaut).

## Erreurs et journaux

- Format d'erreur commun ; une erreur inattendue renvoie « Une erreur interne est survenue. » sans détail.
- Journal d'audit des actions sensibles (inscription, connexions, mots de passe, rôles, agences, codes, dossiers de vérification et consultation des pièces,
  réponses, annulations et expirations des réservations, affectation des chauffeurs, paiements, virements et
  comptes de versement, envoi, signature, contestation et clôture des états des lieux),
  sans mot de passe ni code. Numéros et adresses masqués dans les journaux des fournisseurs « console ».

## Fichiers, vérifications et annonces (phases 2 à 4)

- Pièces d'identité, documents d'agence et de véhicule : stockage privé, type vérifié sur le contenu, liens
  de lecture signés de 5 minutes, réservés au propriétaire du fichier et à l'administration ; chaque
  consultation d'un dossier par un administrateur est inscrite au journal d'audit.
- Personne n'examine son propre dossier ; une décision est unique (mise à jour conditionnelle) et motivée.
- Photos d'annonce publiques **seulement** une fois l'annonce publiée, servies par l'API (le stockage n'est
  jamais ouvert) ; retirées du public dès qu'une annonce est suspendue ou archivée.
- Immatriculation jamais affichée publiquement ; annonce gérée seulement par son propriétaire, ou par le
  titulaire et le gérant de l'agence (404 pour toute autre personne, 403 si l'agence est suspendue).
- Limites d'envoi : 30 fichiers et 60 photos par heure et par compte ; 15 photos par annonce, garanti par la
  base.
- Une assurance ou une visite technique expirée suspend l'annonce automatiquement, même si un renouvellement
  est en attente.
- Recherche et fiches publiques : seulement les annonces publiées d'un propriétaire actif ou d'une agence
  vérifiée ; ni immatriculation, ni nom complet, ni adresse exacte, ni notes du calendrier (détail dans
  [`RECHERCHE.md`](RECHERCHE.md#ce-qui-nest-jamais-public)). Paramètres bornés par le schéma (90 jours de
  dates au plus, 50 pages de 20 résultats).

## Réservations (phase 5)

- **Prix calculé par le serveur** et figé à la demande : le corps de la requête n'accepte aucun montant
  (`expectedTotalAmount` sert seulement à détecter un changement de prix) ; commission arrondie au franc
  inférieur, montants d'annulation enregistrés une seule fois (testé).
- Une demande ou une réservation n'est visible que par ses parties : le locataire, le propriétaire, le titulaire
  et les gérants de l'agence (404 pour tout autre compte, y compris un chauffeur ou un membre d'une autre agence).
- Concurrence : dates bloquées garanties par la base (contraintes d'exclusion), réponse et annulation sous verrou,
  changements d'état conditionnels ; deux acceptations, un double envoi ou une échéance reçue deux fois ne
  produisent qu'un seul effet (testé).
- Abus : 5 demandes en attente au plus par locataire, compte verrouillé le temps de l'enregistrement ; un
  propriétaire ou un membre de l'agence ne peut pas réserver son propre véhicule.
- Données personnelles : le loueur voit le prénom, le nom et les vérifications du locataire, jamais son e-mail,
  ni son téléphone avant le paiement ; le chauffeur voit le prénom et l'initiale du locataire avant le paiement,
  et jamais aucun montant. L'immatriculation n'est donnée qu'au chauffeur affecté (au locataire une fois la
  réservation payée, en phase 6). Les commentaires d'annulation restent internes.
- Aucun SMS pour les réservations (application et e-mail seulement) : pas de coût ni de pompage possible par ce
  biais (testé, y compris dans le parcours du navigateur).

## Paiements et versements (phase 6)

- **Montants calculés par le serveur** : la requête de paiement ne contient aucun montant ; prix, caution, frais
  et règle de frais sont figés sur chaque paiement et chaque virement (testé).
- **L'état vient toujours de l'agrégateur** : un message reçu (webhook) n'est cru qu'après vérification de sa
  signature HMAC-SHA256 (horodatage à 5 minutes près, corps brut), et ne fait que déclencher une demande d'état
  à l'API de FeexPay ; l'adresse de retour de la page de carte n'a aucun effet. Chaque message n'est traité
  qu'une fois (identifiant d'envoi unique en base).
- **Pas de double effet** : une tentative en cours par réservation et un seul paiement qui la confirme
  (index uniques), paiement et expiration sous verrou avec des changements d'état conditionnels ; un
  virement par réservation et par raison (`dedupeKey` unique) ; clé d'idempotence enregistrée avant chaque
  envoi, gardée tant que l'agrégateur n'a pas répondu, de sorte qu'un envoi répété ne crée pas de second
  virement (testé).
- **Compte de versement** (cible d'un détournement) : réservé au propriétaire ou au titulaire de l'agence
  (403 pour un gérant ou un chauffeur), code SMS envoyé au **numéro vérifié du titulaire** et jamais au numéro
  saisi, délai de 24 h avant qu'un nouveau compte serve, titulaire prévenu par e-mail, audit avec numéros
  masqués. Un remboursement ne part que vers le numéro qui a payé ou le numéro vérifié du locataire.
- **Données personnelles** : numéros masqués partout sauf dans le formulaire de saisie ; la plaque et le
  téléphone du loueur ne sont donnés au locataire, et le téléphone du locataire au loueur, qu'une fois la
  réservation payée (testé).
- **Configuration** : le simulateur de paiement (`PAYMENT_PROVIDER=development`) et l'adresse du bac à sable
  de FeexPay sont refusés en production ; clés FeexPay exigées quand il est choisi.
- Seuls les codes passent par SMS ; paiements, remboursements et versements préviennent dans l'application et
  par e-mail (testé, y compris dans le parcours du navigateur).

## Contrats et états des lieux (phase 7)

- **Contrat figé** : écrit une seule fois, juste après le paiement qui confirme la réservation (hors de la
  transaction du paiement, qu'il ne peut donc pas bloquer ; à la première consultation s'il manque), avec son
  empreinte SHA-256 ; à chaque lecture, un contenu qui ne correspond plus à son empreinte est refusé et
  journalisé (testé). Les changements d'annonce, de compte ou de modèle ne le touchent pas (testé).
- **Accès** : contrat, PDF et états des lieux réservés aux parties de la réservation (404 pour les autres) ;
  le chauffeur affecté voit le contrat sans aucun montant ; seul le locataire signe ou conteste, seuls le
  loueur, l'agence et le chauffeur affecté remplissent (testé).
- **Photos et justificatifs** : type reconnu au contenu du fichier (photo, ou PDF pour le seul justificatif
  d'une retenue), stockage privé, liens de lecture signés valables 5 minutes, horodatage par le serveur à la
  réception ; 120 envois par heure et par compte au plus.
- **Signature par code** : le code part par SMS au **numéro vérifié du locataire**, jamais à un numéro saisi
  par le loueur, avec les limites communes des codes ; le numéro reste masqué à l'écran.
- **Pas de signature sur une version non relue** : chaque réponse porte la version lue (409 sinon) ; un état
  des lieux signé n'est plus modifiable (testé).
- **Caution** : la retenue ne dépasse jamais la caution (contrôle de l'API et contrainte en base), versée au
  loueur sans commission, gardée par Dohoun si elle est contestée. Réponse du locataire, acceptation tacite et
  clôture automatique passent sous verrou de la réservation, avec des changements d'état conditionnels et une
  clé unique par virement : un seul règlement même quand ils arrivent ensemble (testé).
- Seuls les codes de signature passent par SMS ; le reste prévient dans l'application et par e-mail.

## Avis et notifications (phase 8)

- **Écriture** : seules les parties d'une réservation terminée après un départ signé écrivent un avis, une
  fois par côté, dans les 14 jours (404 ou 409 sinon) ; un avis n'est plus modifiable. Un commentaire avec un
  numéro, une adresse e-mail ou un lien est refusé (400), pour que les échanges restent sur Dohoun (testé).
- **Publication à l'aveugle** : un avis non publié n'est visible que de son auteur ; la publication des deux
  avis, ou d'un avis seul à la fin du délai, passe sous verrou de la réservation et n'a lieu qu'une fois
  (testé).
- **Visibilité** : seuls les avis publiés et non masqués sont renvoyés et comptent dans les moyennes. Les avis
  sur un locataire ne sont visibles que de ce locataire et des loueurs qui ont reçu une demande de sa part
  (404 pour les autres comptes) (testé).
- **Profils publics** : prénom et initiale, badges, ancienneté, ville, locations terminées, note et annonces
  publiées ; jamais de nom complet, de téléphone, d'e-mail ni de plaque (testé). Un compte suspendu, un compte
  qui n'est pas propriétaire et une agence non vérifiée renvoient 404.
- **Signalements** : réservés aux comptes connectés, sur un avis visible pour eux ; un seul par compte et par
  avis, pas sur son propre avis ni celui de son agence (409) ; 20 par heure et par compte au plus (429) ;
  inscrits au journal d'audit avec leur motif (testé). L'avis reste visible jusqu'à la décision de
  l'opératrice (phase 9).
- **Désinscription en un clic** : le lien porte un jeton `compte.famille.signature`, signé par HMAC-SHA256
  avec une clé dérivée de `OTP_SECRET` (et propre à cet usage) ; un jeton modifié, ou pour une famille
  obligatoire, est refusé (400). Le lien ne coupe que la famille de l'e-mail, sans connexion ni autre accès au
  compte ; le changement est journalisé avec sa source (testé).
- **Familles obligatoires** : compte et sécurité, réservations, paiements et états des lieux ne se coupent
  pas (400) ; seuls les rappels et les avis le peuvent. Une famille coupée n'arrête que l'e-mail : la
  notification reste dans l'application.
- **Rappels** : décidés sous verrou de la réservation et enregistrés une fois par échéance et par
  destinataire, jamais envoyés si la réservation a changé d'état (testé). Aucun rappel ni avis ne part par SMS.

## Administration et litiges (phase 9)

- **Espace d'administration** : toutes les routes `/api/v1/admin/*` demandent le rôle `ADMIN` (403 pour
  les autres comptes, 401 sans connexion), y compris le dossier d'un litige ; l'espace
  `/compte/administration` n'est affiché qu'à ce rôle. Chaque action de l'opératrice est inscrite au journal
  d'audit avec son identité et son motif (testé).
- **Litiges** : seules les parties (locataire, propriétaire, titulaire ou gérant de l'agence) ouvrent et
  lisent un litige ; le chauffeur et les autres comptes reçoivent 404 (testé). Le locataire ne voit ni la
  commission, ni la dette, ni le versement du loueur. 30 messages par heure et par compte au plus (429)
  (testé).
- **Pièces jointes** : 5 fichiers par message au plus, taille limitée, type reconnu par le contenu du
  fichier (photo ou PDF) et non par son nom ; fichiers privés, lus par des liens signés valables 5 minutes.
- **Décision et argent** : la décision est prise sous verrou de la réservation et du litige ; une seconde
  décision simultanée est refusée (409) et un seul remboursement est créé (testé). Les montants sont bornés
  par l'argent encore détenu (400 au-delà). Un paiement mis de côté n'est remboursé qu'une fois ; un
  virement reçu, en cours ou peut-être envoyé n'est pas relancé (409) (testé).
- **Suspensions** : un motif est obligatoire ; suspendre un compte ferme ses sessions, clôt ses demandes en
  attente et masque ses annonces. L'opératrice ne peut pas suspendre son propre compte (testé).
- **Réglages et journal** : les réglages sont affichés en lecture seule, sans aucun secret (clés, mots de
  passe, jetons) ; le journal d'audit se lit et se filtre, sans route pour le modifier ni le supprimer.

## Données personnelles (phase 10)

Détail dans [`DONNEES_PERSONNELLES.md`](DONNEES_PERSONNELLES.md).

- **Copie des données** : seulement celles du compte (l'autre partie en prénom et initiale) ; archive en
  stockage privé, lien signé de 10 minutes, demandé par le compte lui-même (404 pour un autre compte),
  effacée après 7 jours ; une demande par 24 heures (testé).
- **Suppression** : confirmée par le mot de passe (5 erreurs en 15 minutes) ou par un code e-mail ;
  refusée tant qu'une location, un litige ou de l'argent est en cours ; sessions fermées et connexion
  refusée aussitôt (testé). L'opératrice ne supprime pas son propre compte par l'administration.
- **Effacement** : identité, fichiers personnels, sessions et moyens de contact effacés 30 jours après ;
  numéros masqués dans les pièces comptables ; adresse IP et navigateur retirés du journal (testé).
- **Purges** : la purge du journal d'audit garde les entrées liées à de l'argent. Corrigé pendant la
  revue : un filtre `NOT IN` sur la cible écartait toutes les entrées sans cible (NULL en SQL), qui
  n'auraient jamais été purgées (testé).

## Bêta fermée (phase 10)

Détail dans [`BETA.md`](BETA.md).

- **Codes** : 40 bits tirés au hasard ; seule une empreinte HMAC-SHA256 (clé `OTP_SECRET`) est gardée, et
  le code n'est montré qu'une fois à l'opératrice. Une copie de la base ne permet pas de retrouver les codes.
- **Message identique** pour un code inconnu, désactivé, expiré ou épuisé ; 10 codes refusés par heure et
  par adresse IP, puis 429 (testé).
- **Dernière utilisation** : consommée par une mise à jour conditionnelle dans la transaction qui crée le
  compte ; deux inscriptions simultanées n'en prennent qu'une (testé).
- **Google** : le code voyage dans l'état de la connexion gardé dans Redis, jamais dans un cookie lisible ;
  il n'est utilisé que si la connexion crée un compte.
- **Risque accepté** : une invitation d'agence en attente dispense de code la personne qui donne le
  numéro invité. Quelqu'un qui connaît ce numéro peut donc créer un compte ordinaire ; il ne peut pas
  accepter l'invitation sans vérifier le numéro par SMS.
- **Moteurs de recherche** : `X-Robots-Tag: noindex, nofollow` sur chaque page et robots.txt fermé tant
  que `ALLOW_INDEXING` ne vaut pas `true` (testé dans le navigateur). Ce n'est pas un contrôle d'accès :
  les pages publiques restent visibles.

## Secrets et configuration

- Configuration validée au démarrage (Zod) ; `.env` jamais versionné, seuls les `.env.example` le sont.
- `OTP_SECRET` d'au moins 32 caractères.
- Refusé en production : fournisseurs SMS et e-mail `console` ; fournisseurs `outbox` (tests) refusés
  hors `NODE_ENV=test`.
- Swagger désactivé par défaut en production (`SWAGGER_ENABLED`).
- Adresse IP des visiteurs : `TRUST_PROXY` fixé au nombre exact de relais (1 en production).

## Avant la mise en ligne

Ces points sont planifiés dans la phase 10 : [`MISE_EN_PRODUCTION.md`](MISE_EN_PRODUCTION.md).

- Brancher les vrais fournisseurs de SMS et d'e-mails ; activer SPF, DKIM et DMARC sur le domaine d'envoi.
- HTTPS de bout en bout, cookies `Secure`, `TRUST_PROXY=1` derrière le serveur frontal.
- Rotation des secrets, comptes de service à privilèges minimaux. Les sauvegardes chiffrées (base et
  fichiers) sont en place : [`SAUVEGARDES.md`](SAUVEGARDES.md).
- Surveillance des pics d'envoi de SMS. Journaux, suivi des erreurs et alertes :
  [`SURVEILLANCE.md`](SURVEILLANCE.md).
- Mise en cache des réponses publiques à étudier avec les journaux de la bêta.
- Rattachement de Google depuis un compte connecté (prévu plus tard).
- Durées de conservation et contrats gardés tels quels à faire valider par un juriste ; déclaration à
  l'APDP ([`DONNEES_PERSONNELLES.md`](DONNEES_PERSONNELLES.md)).
- Paiements : adresse IP fixe du serveur déclarée à FeexPay (virements), clés de production et secret du
  webhook dans le coffre de secrets, alerte de l'opératrice sur les virements en attente de solde ou « À
  corriger » (écran en phase 9), cadre BCEAO / UEMOA pour la conservation des fonds.
- États des lieux : durée de conservation des photos et des contrats à fixer avec la revue des données
  personnelles ; arbitrage des retenues contestées (litiges, phase 9).
