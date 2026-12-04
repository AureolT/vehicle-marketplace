# Authentification

Décisions de la phase 1 :

- **Inscription par e-mail** : prénom, nom, e-mail et mot de passe (haché avec argon2), ou Google.
  Aucun numéro ni SMS à l'inscription. Un **code envoyé par e-mail** doit être saisi avant toute
  utilisation du compte : aucune session n'est ouverte, et aucune session existante n'est acceptée,
  tant que l'adresse n'est pas confirmée.
- **Après l'inscription** : une inscription directe (bouton « Créer un compte ») mène à
  « Que souhaitez-vous faire ? » (`/compte/bienvenue`) : louer un véhicule, mettre son véhicule en
  location, représenter une agence. Une inscription commencée depuis une page précise (paramètre
  `suite`, par exemple une réservation ou le lien d'une invitation d'agence) y revient directement,
  sans cette question. Même règle pour un nouveau compte Google.
- **Un compte par personne**, identifié par son e-mail (unique). Le numéro est facultatif et unique
  quand il est renseigné.
- **Numéro demandé quand il sert** : il est ajouté et vérifié par SMS depuis le compte, et exigé
  (403, `code: PHONE_NOT_VERIFIED`) pour créer une agence, devenir propriétaire, accepter une
  invitation d'agence et, plus tard, réserver. Saisie locale acceptée (« 01 97 00 00 00 »), stockage
  E.164 (`+2290197000000`), mobiles étrangers acceptés (diaspora). Chiffres uniquement (400 sinon).
- **Connexion** : e-mail **ou** numéro, et mot de passe.
- **Mot de passe oublié** : code par e-mail si l'on saisit son adresse, par SMS si l'on saisit son
  numéro. Recevoir le code vaut confirmation de l'adresse ou du numéro.
- **Sessions** : jeton aléatoire stocké en empreinte dans la base, transmis dans un cookie `httpOnly`
  sécurisé ; révocables à tout moment.

## Codes de vérification (e-mail et SMS)

| Règle                          | Valeur                                                        |
|--------------------------------|---------------------------------------------------------------|
| Format                         | 6 chiffres, tirage cryptographique                            |
| Validité                       | 10 minutes                                                    |
| Essais                         | 5 maximum par code, puis le code est inutilisable             |
| Usage                          | unique ; propre à un canal (e-mail, SMS) et à un usage (confirmation de l'e-mail, vérification du numéro, réinitialisation, transfert de titularité) |
| Nouveau code                   | invalide le précédent                                         |
| Délai entre deux envois        | 60 secondes par destinataire et par usage                     |
| Plafond par destinataire       | 5 codes par heure (adresse e-mail ou numéro)                  |
| Plafond par compte             | 10 codes par heure, tous destinataires confondus              |
| Plafond par adresse IP         | 20 codes par heure                                            |
| Stockage                       | empreinte HMAC-SHA256 avec la clé `OTP_SECRET`, jamais le code |
| Message d'erreur               | toujours « Code invalide ou expiré. » (ne révèle rien)        |
| Journal d'audit                | `otp.requested`, `otp.verified` (sans le code)                |

Pourquoi un HMAC et pas un simple SHA-256 : un code n'a qu'un million de valeurs possibles ; sans clé
secrète, une fuite de la base permettrait de retrouver un code en quelques secondes.

## Envoi des e-mails

L'envoi passe par l'interface `EmailSender` (`backend/src/email/`), comme les SMS. Fournisseurs disponibles :

| `EMAIL_PROVIDER` | Usage                                                                 |
|------------------|-----------------------------------------------------------------------|
| `console`        | Développement : l'e-mail s'affiche dans les logs, adresse masquée. Interdit en production. |
| `outbox`         | Tests de bout en bout : l'e-mail est écrit dans un dossier. Réservé à `NODE_ENV=test`. |
| `brevo`          | Production et recette : API transactionnelle de Brevo. Voir [`NOTIFICATIONS.md`](NOTIFICATIONS.md#fournisseurs-e-mails-et-sms). |

L'API refuse de démarrer en production avec `console`.

## Envoi des SMS

L'envoi passe par l'interface `SmsSender` (`backend/src/sms/`). Fournisseurs disponibles :

| `SMS_PROVIDER` | Usage                                                                 |
|----------------|-----------------------------------------------------------------------|
| `console`      | Développement : le message s'affiche dans les logs, numéro masqué. Interdit en production. |
| `outbox`       | Tests de bout en bout : le message est écrit dans un dossier. Réservé à `NODE_ENV=test`. |
| `bulkgate`     | Production et recette : API de BulkGate, expéditeur « Dohoun ». Voir [`NOTIFICATIONS.md`](NOTIFICATIONS.md#fournisseurs-e-mails-et-sms). |

L'API refuse de démarrer en production avec `console`.

## Limitation des abus

Les compteurs sont tenus dans Redis (`backend/src/redis/rate-limiter.service.ts`) : fenêtre fixe pour
les plafonds horaires, verrou à durée limitée pour le délai entre deux envois. Une demande refusée
renvoie **429** avec le délai d'attente.

## Routes (`/api/v1/auth`)

Le détail des corps et des réponses est dans Swagger (`/api/docs`, rubrique « Authentification »).

| Route                          | Accès     | Effet                                                              |
|--------------------------------|-----------|--------------------------------------------------------------------|
| `POST /signup`                 | public    | Crée le compte (non confirmé) et envoie un code par e-mail, 202 ; 10 par heure et par IP. Bêta fermée : `invitationCode` ou `invitationPhone` ([`BETA.md`](BETA.md)) |
| `POST /email/verify`           | public    | Confirme l'adresse avec le code, ouvre la session, 200             |
| `POST /email/request-code`     | public    | Renvoie le code de confirmation, 202 (réponse identique que le compte existe ou non) |
| `POST /login`                  | public    | E-mail ou numéro + mot de passe, ouvre la session, 200 ; e-mail non confirmé : 403 `EMAIL_NOT_VERIFIED` et nouveau code |
| `POST /logout`                 | connecté  | Révoque la session courante, 204                                    |
| `POST /password/request-code`  | public    | Code par e-mail ou SMS selon l'identifiant, si le compte existe, 202 |
| `POST /password/reset`         | public    | Vérifie le code, change le mot de passe, révoque toutes les sessions, 204 |
| `GET /me`                      | connecté  | Profil de l'utilisateur connecté                                   |

Les demandes de code répondent toujours la même chose (« Si un compte correspond, un code vient de lui
être envoyé. »). L'inscription, elle, signale une adresse déjà utilisée (409), comme tout formulaire
classique : c'est pourquoi elle est limitée à 10 tentatives par heure et par adresse IP.

Une adresse saisie par quelqu'un d'autre ne bloque pas son vrai titulaire : une inscription **jamais
confirmée ni utilisée** (aucun e-mail ou numéro vérifié, aucune session, aucun compte Google lié) peut
être reprise par une nouvelle inscription ou par Google, qui efface le mot de passe choisi par l'inconnu.
« Mot de passe oublié » permet aussi au titulaire de reprendre la main.

Le format d'erreur commun porte un champ facultatif `code` (`EMAIL_NOT_VERIFIED`,
`PHONE_NOT_VERIFIED`) quand le site doit réagir à une erreur précise.

## Sessions

| Règle            | Valeur                                                                   |
|------------------|--------------------------------------------------------------------------|
| Jeton            | 256 bits aléatoires, stocké en base sous forme d'empreinte SHA-256        |
| Cookie           | `dohoun_session`, `HttpOnly`, `SameSite=Lax`, `Secure` en production, chemin `/` |
| Durée            | 30 jours ; dernière utilisation enregistrée au plus toutes les 5 minutes |
| Révocation       | déconnexion, réinitialisation du mot de passe (toutes les sessions), compte suspendu |

Toutes les routes exigent une session **sauf** celles marquées `@Public()` (garde global `SessionGuard`) :
un oubli ne peut pas exposer une route. `SameSite=Lax` empêche l'envoi du cookie par une requête
`POST` venant d'un autre site (protection contre les requêtes forgées).

## Mots de passe et tentatives de connexion

- Hachage **argon2id** (19 Mio, 2 itérations : minimum recommandé par l'OWASP), 8 à 128 caractères.
- Même message « Identifiant ou mot de passe incorrect. » et même temps de calcul que le compte existe ou non.
- **5 échecs en 15 minutes** pour un identifiant (e-mail ou numéro), ou **30 pour une adresse IP**, bloquent
  les tentatives (429). Une connexion réussie remet le compteur de l'identifiant à zéro ; une
  réinitialisation du mot de passe remet à zéro ceux de l'e-mail et du numéro.
- Compte suspendu : connexion refusée (403) et sessions existantes rejetées.

## Journal d'audit

`auth.signup`, `auth.login`, `auth.login.failed`, `auth.logout`, `auth.password.reset`,
`otp.requested`, `otp.verified` — avec l'adresse IP et le navigateur, jamais de mot de passe ni de code.

## Connexion avec Google

Flux OpenID Connect « code d'autorisation » avec PKCE, `state` et `nonce` (bibliothèque `openid-client`).
Google fournit une adresse e-mail **vérifiée** : le compte est créé directement, sans numéro. Si Google
ne transmet pas le prénom ou le nom, un écran les demande.

```mermaid
flowchart TD
    A[GET /auth/google] --> B[Google : choix du compte]
    B --> C[GET /auth/google/callback]
    C --> D{Compte Google déjà lié ?}
    D -- Oui --> E[Session ouverte → page demandée, par défaut /compte]
    D -- Non --> F{Adresse d'un compte Dohoun actif ?}
    F -- Oui --> G[Connexion : « connectez-vous avec votre mot de passe »]
    F -- Non --> H{Prénom et nom fournis ?}
    H -- Oui --> K[Nouveau compte locataire sans mot de passe]
    H -- Non --> I[Écran prénom et nom → POST /auth/google/complete]
    I --> K
    K --> E
```

| Route                             | Effet                                                                  |
|-----------------------------------|------------------------------------------------------------------------|
| `GET /auth/google`                | Redirige vers Google ; 404 si la connexion Google n'est pas configurée |
| `GET /auth/google/callback`       | Retour de Google, puis redirection vers l'application web              |
| `GET /auth/google/pending`        | Nom et e-mail fournis par Google (pré-remplissage)                     |
| `POST /auth/google/complete`      | Crée le compte avec le prénom et le nom saisis, et ouvre la session |

Redirections après le retour de Google (`FRONTEND_URL`) : la page demandée au départ (paramètre
`suite`, adresse du site uniquement, par défaut `/compte`) avec `?notification=connexion-google` ou
`bienvenue-google` ; `/inscription/google` (prénom ou nom à saisir) ; ou `/connexion?erreur=…` avec
`email-existant`, `email-non-verifie`, `email-non-confirme` (compte lié dont l’adresse, différente de celle de Google, n’est pas confirmée), `compte-suspendu`, `invitation-requise`, `invitation-invalide`, `trop-de-tentatives` (bêta fermée, [`BETA.md`](BETA.md)) ou `google`.

Pas de rattachement automatique à un compte **actif** de même adresse : son titulaire se connecte avec son
mot de passe. Le rattachement de Google depuis un compte connecté viendra plus tard.

Sécurité :
- `state`, `nonce` et vérificateur PKCE conservés 10 minutes dans Redis, lus une seule fois
  (une réponse de Google ne peut pas être rejouée) ;
- `state` lié au navigateur par le cookie `dohoun_oauth_state` (empêche de connecter quelqu'un
  au compte d'un attaquant) ;
- inscription en attente conservée 30 minutes (cookie `dohoun_google_pending`) ;
- une adresse que Google n'a pas vérifiée est refusée ;
- un compte Google ne peut être lié qu'à un seul compte Dohoun.

### Créer les identifiants Google (une fois par environnement)

1. Ouvrir https://console.cloud.google.com/ et créer un projet « Dohoun ».
2. **Google Auth Platform → Branding** : nom de l'application « Dohoun », e-mail d'assistance.
3. **Audience** : type « Externe », statut « Test » ; ajouter son adresse Gmail dans « Utilisateurs test ».
4. **Data access** : portées `openid`, `email`, `profile` (non sensibles, aucune validation Google requise).
5. **Clients → Créer un client** : type « Application Web », nom « Dohoun (développement) ».
   - Origines JavaScript autorisées : `http://localhost:3000`
   - URI de redirection autorisés : `http://localhost:3000/api/v1/auth/google/callback`
6. Copier l'ID client et le code secret **dans `backend/.env`** (jamais dans un fichier versionné) :

```dotenv
GOOGLE_CLIENT_ID=xxxxxxxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=xxxxxxxx
GOOGLE_REDIRECT_URI=http://localhost:3000/api/v1/auth/google/callback
```

Sans ces trois variables, l'API fonctionne normalement et la connexion Google répond « indisponible ».

## Rôles et autorisations

| Rôle     | Obtention                                                        |
|----------|------------------------------------------------------------------|
| `RENTER` | automatique à l'inscription                                      |
| `OWNER`  | `POST /api/v1/users/me/roles/owner` (cumulable avec `RENTER`)     |
| `ADMIN`  | commande `admin:create` uniquement (jamais via l'API publique)   |

Une route réservée se déclare avec `@Roles('ADMIN')` : sans le rôle, réponse **403**. Le contrôle est fait
par le même garde global que l'authentification, après elle.

## Profil (`/api/v1/users/me`)

| Route                        | Effet                                                                     |
|------------------------------|---------------------------------------------------------------------------|
| `PATCH /users/me`            | Prénom et nom                                                             |
| `POST /users/me/email/request-code` | Envoie un code à la nouvelle adresse ; l'ancienne reste active      |
| `POST /users/me/email`       | Change d'adresse avec le code reçu (la nouvelle est confirmée)            |
| `POST /users/me/phone`       | Ajoute ou change le numéro (non vérifié) et envoie un code par SMS ; 409 s'il appartient à un autre compte |
| `POST /users/me/phone/request-code` | Renvoie un code SMS ; 409 si déjà vérifié, 422 sans numéro    |
| `POST /users/me/phone/verify` | Vérifie le code et marque le numéro comme vérifié                      |
| `POST /users/me/password`    | Change le mot de passe (actuel exigé) ou le définit (compte Google) ; ferme les autres sessions ; 5 erreurs en 15 min → 429 |
| `POST /users/me/roles/owner` | Devenir propriétaire (sans effet si déjà propriétaire) ; numéro vérifié exigé |

Le profil indique `phoneVerified`, `emailVerified` et `hasPassword` (faux pour un compte créé avec
Google sans mot de passe).

## Administration (`/api/v1/admin/users`, rôle `ADMIN`)

| Route                              | Effet                                                                 |
|------------------------------------|-----------------------------------------------------------------------|
| `GET /admin/users`                 | Liste paginée par curseur (`limit`, `cursor`, `search` sur numéro, prénom, nom) |
| `PATCH /admin/users/{id}/status`   | Suspendre ou réactiver ; motif obligatoire ; suspension = sessions fermées ; impossible sur son propre compte |

### Créer l'administrateur initial

```bash
pnpm --filter backend admin:create --phone "01 97 00 00 00" --email adresse@example.com --first-name Prénom --last-name Nom
```

- Numéro sans compte : le compte est créé (rôles `ADMIN` et `RENTER`, numéro considéré comme vérifié)
  avec un **mot de passe provisoire aléatoire affiché une seule fois**, à changer dès la première connexion.
  `--email` est alors obligatoire.
- Numéro déjà inscrit : le compte est promu `ADMIN`, son mot de passe est inchangé.
- Chaque exécution est tracée dans le journal d'audit (`admin.bootstrap`).

Audit de ces actions : `user.profile.updated`, `user.password.changed`, `user.password.set`,
`user.phone.verified`, `user.role.granted`, `admin.user.suspended`, `admin.user.reactivated` (avec le motif), `admin.bootstrap`.
