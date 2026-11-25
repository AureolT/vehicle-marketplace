# Authentification

Décisions de la phase 1 :

- **Identifiant** : numéro de mobile, vérifié par SMS. Saisie locale acceptée (« 01 97 00 00 00 »),
  stockage au format international E.164 (`+2290197000000`). Les mobiles étrangers sont acceptés (diaspora).
- **Connexion** : numéro + mot de passe (haché avec argon2).
- **Code SMS** : vérification du numéro à l'inscription et réinitialisation du mot de passe.
- **Sessions** : jeton aléatoire stocké en empreinte dans la base, transmis dans un cookie `httpOnly`
  sécurisé ; révocables à tout moment.

## Codes de vérification (SMS)

| Règle                          | Valeur                                                        |
|--------------------------------|---------------------------------------------------------------|
| Format                         | 6 chiffres, tirage cryptographique                            |
| Validité                       | 10 minutes                                                    |
| Essais                         | 5 maximum par code, puis le code est inutilisable             |
| Usage                          | unique ; propre à un usage (inscription ≠ réinitialisation)   |
| Nouveau code                   | invalide le précédent                                         |
| Délai entre deux envois        | 60 secondes par numéro et par usage                           |
| Plafond par numéro             | 5 codes par heure                                             |
| Plafond par adresse IP         | 20 codes par heure                                            |
| Stockage                       | empreinte HMAC-SHA256 avec la clé `OTP_SECRET`, jamais le code |
| Message d'erreur               | toujours « Code invalide ou expiré. » (ne révèle rien)        |
| Journal d'audit                | `otp.requested`, `otp.verified` (sans le code)                |

Pourquoi un HMAC et pas un simple SHA-256 : un code n'a qu'un million de valeurs possibles ; sans clé
secrète, une fuite de la base permettrait de retrouver un code en quelques secondes.

## Envoi des SMS

L'envoi passe par l'interface `SmsSender` (`backend/src/sms/`). Fournisseurs disponibles :

| `SMS_PROVIDER` | Usage                                                                 |
|----------------|-----------------------------------------------------------------------|
| `console`      | Développement et tests : le message s'affiche dans les logs, numéro masqué. Interdit en production. |

Le fournisseur réel (couverture MTN, Moov et Celtiis, nom d'expéditeur « Dohoun ») sera choisi et branché
avant la mise en ligne : l'API refuse de démarrer en production avec `console`.

## Limitation des abus

Les compteurs sont tenus dans Redis (`backend/src/redis/rate-limiter.service.ts`) : fenêtre fixe pour
les plafonds horaires, verrou à durée limitée pour le délai entre deux envois. Une demande refusée
renvoie **429** avec le délai d'attente.

## Routes (`/api/v1/auth`)

Le détail des corps et des réponses est dans Swagger (`/api/docs`, rubrique « Authentification »).

| Route                          | Accès     | Effet                                                              |
|--------------------------------|-----------|--------------------------------------------------------------------|
| `POST /signup/request-code`    | public    | Envoie le code d'inscription (ou un SMS « compte existant »), 202   |
| `POST /signup`                 | public    | Vérifie le code, crée le compte locataire, ouvre la session, 201    |
| `POST /login`                  | public    | Numéro + mot de passe, ouvre la session, 200                        |
| `POST /logout`                 | connecté  | Révoque la session courante, 204                                    |
| `POST /password/request-code`  | public    | Envoie le code de réinitialisation si le compte existe, 202         |
| `POST /password/reset`         | public    | Vérifie le code, change le mot de passe, révoque toutes les sessions, 204 |
| `GET /me`                      | connecté  | Profil de l'utilisateur connecté                                   |

Les demandes de code répondent toujours la même chose (« Si ce numéro peut recevoir un code… ») :
l'API ne révèle jamais si un numéro possède un compte.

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
- Même message « Numéro ou mot de passe incorrect. » et même temps de calcul que le numéro existe ou non.
- **5 échecs en 15 minutes** pour un numéro, ou **30 pour une adresse IP**, bloquent les tentatives (429).
  Une connexion réussie ou un changement de mot de passe remet le compteur du numéro à zéro.
- Compte suspendu : connexion refusée (403) et sessions existantes rejetées.

## Journal d'audit

`auth.signup`, `auth.login`, `auth.login.failed`, `auth.logout`, `auth.password.reset`,
`otp.requested`, `otp.notice`, `otp.verified` — avec l'adresse IP et le navigateur, jamais de mot de passe ni de code.

## Connexion avec Google

Flux OpenID Connect « code d'autorisation » avec PKCE, `state` et `nonce` (bibliothèque `openid-client`).
Le numéro de téléphone reste **obligatoire et vérifié par SMS**.

```mermaid
flowchart TD
    A[GET /auth/google] --> B[Google : choix du compte]
    B --> C[GET /auth/google/callback]
    C --> D{Compte Google déjà lié ?}
    D -- Oui --> E[Session ouverte → accueil]
    D -- Non --> F[Écran « Vérifiez votre téléphone »]
    F --> G[POST /auth/google/request-code]
    G --> H[POST /auth/google/complete avec le code]
    H --> I{Numéro déjà inscrit ?}
    I -- Oui --> J[Google rattaché au compte existant]
    I -- Non --> K[Nouveau compte locataire sans mot de passe]
    J --> E
    K --> E
```

| Route                             | Effet                                                                  |
|-----------------------------------|------------------------------------------------------------------------|
| `GET /auth/google`                | Redirige vers Google ; 404 si la connexion Google n'est pas configurée |
| `GET /auth/google/callback`       | Retour de Google, puis redirection vers l'application web              |
| `GET /auth/google/pending`        | Nom et e-mail fournis par Google (pré-remplissage)                     |
| `POST /auth/google/request-code`  | Code SMS pour vérifier le téléphone                                    |
| `POST /auth/google/complete`      | Vérifie le code, crée ou rattache le compte, ouvre la session          |

Redirections après le retour de Google (`FRONTEND_URL`) : `/` (connecté), `/inscription/google`
(téléphone à vérifier), `/connexion?erreur=google` ou `/connexion?erreur=compte-suspendu`.

Sécurité :
- `state`, `nonce` et vérificateur PKCE conservés 10 minutes dans Redis, lus une seule fois
  (une réponse de Google ne peut pas être rejouée) ;
- `state` lié au navigateur par le cookie `dohoun_oauth_state` (empêche de connecter quelqu'un
  au compte d'un attaquant) ;
- inscription en attente conservée 30 minutes (cookie `dohoun_google_pending`) ;
- l'e-mail Google n'est repris que s'il est vérifié par Google et libre chez Dohoun ;
- un compte Dohoun ne peut être lié qu'à un seul compte Google.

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
| `PATCH /users/me`            | Prénom, nom, e-mail (une nouvelle adresse repasse en « non vérifiée »)    |
| `POST /users/me/password`    | Change le mot de passe (actuel exigé) ou le définit (compte Google) ; ferme les autres sessions ; 5 erreurs en 15 min → 429 |
| `POST /users/me/roles/owner` | Devenir propriétaire (sans effet si déjà propriétaire)                    |

Le profil indique `hasPassword` : faux pour un compte créé avec Google sans mot de passe.

## Administration (`/api/v1/admin/users`, rôle `ADMIN`)

| Route                              | Effet                                                                 |
|------------------------------------|-----------------------------------------------------------------------|
| `GET /admin/users`                 | Liste paginée par curseur (`limit`, `cursor`, `search` sur numéro, prénom, nom) |
| `PATCH /admin/users/{id}/status`   | Suspendre ou réactiver ; motif obligatoire ; suspension = sessions fermées ; impossible sur son propre compte |

### Créer l'administrateur initial

```bash
pnpm --filter backend admin:create --phone "01 97 00 00 00" --first-name Prénom --last-name Nom
```

- Numéro sans compte : le compte est créé (rôles `ADMIN` et `RENTER`) avec un **mot de passe provisoire
  aléatoire affiché une seule fois**, à changer dès la première connexion.
- Numéro déjà inscrit : le compte est promu `ADMIN`, son mot de passe est inchangé.
- Chaque exécution est tracée dans le journal d'audit (`admin.bootstrap`).

Audit de ces actions : `user.profile.updated`, `user.password.changed`, `user.password.set`,
`user.role.granted`, `admin.user.suspended`, `admin.user.reactivated` (avec le motif), `admin.bootstrap`.
