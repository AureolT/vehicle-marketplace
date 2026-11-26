# Authentification

Décisions de la phase 1 :

- **Inscription en un seul formulaire** : prénom, nom, e-mail, numéro de mobile et mot de passe
  (haché avec argon2). L'e-mail et le numéro sont **obligatoires et uniques**. Aucun SMS à l'inscription.
- **Numéro de mobile** : saisie locale acceptée (« 01 97 00 00 00 »), stockage au format international
  E.164 (`+2290197000000`). Les mobiles étrangers sont acceptés (diaspora).
- **Connexion** : e-mail **ou** numéro, et mot de passe.
- **Vérification du numéro par SMS, plus tard** : depuis le compte. Elle est exigée pour accepter une
  invitation d'agence, et le sera pour réserver ou publier un véhicule. Le code de « Mot de passe oublié »
  vaut aussi vérification, puisqu'il prouve la possession du numéro.
- **Vérification de l'e-mail** : par lien, quand un service d'envoi d'e-mails sera branché. D'ici là,
  l'adresse est enregistrée « non vérifiée » (sauf adresse confirmée par Google).
- **Sessions** : jeton aléatoire stocké en empreinte dans la base, transmis dans un cookie `httpOnly`
  sécurisé ; révocables à tout moment.

## Codes de vérification (SMS)

| Règle                          | Valeur                                                        |
|--------------------------------|---------------------------------------------------------------|
| Format                         | 6 chiffres, tirage cryptographique                            |
| Validité                       | 10 minutes                                                    |
| Essais                         | 5 maximum par code, puis le code est inutilisable             |
| Usage                          | unique ; propre à un usage (vérification du numéro ≠ réinitialisation) |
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
| `POST /signup`                 | public    | Crée le compte locataire, ouvre la session, 201 ; 10 par heure et par IP |
| `POST /login`                  | public    | E-mail ou numéro + mot de passe, ouvre la session, 200              |
| `POST /logout`                 | connecté  | Révoque la session courante, 204                                    |
| `POST /password/request-code`  | public    | Envoie le code de réinitialisation si le compte existe, 202         |
| `POST /password/reset`         | public    | Vérifie le code, change le mot de passe, révoque toutes les sessions, 204 |
| `GET /me`                      | connecté  | Profil de l'utilisateur connecté                                   |

La demande de code « Mot de passe oublié » répond toujours la même chose (« Si ce numéro peut recevoir
un code… »). L'inscription, elle, signale un numéro ou un e-mail déjà utilisé (409), comme tout formulaire
classique : c'est pourquoi elle est limitée à 10 tentatives par heure et par adresse IP.

Un numéro saisi par quelqu'un d'autre ne bloque pas son vrai titulaire : « Mot de passe oublié » lui
envoie un code, lui donne la main sur le compte, ferme les sessions ouvertes et marque le numéro vérifié.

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
Google fournit une adresse e-mail **vérifiée** ; il reste à saisir le numéro de mobile (sans code SMS,
vérifiable ensuite depuis le compte).

```mermaid
flowchart TD
    A[GET /auth/google] --> B[Google : choix du compte]
    B --> C[GET /auth/google/callback]
    C --> D{Compte Google déjà lié ?}
    D -- Oui --> E[Session ouverte → accueil]
    D -- Non --> F{Adresse déjà utilisée par un compte Dohoun ?}
    F -- Oui --> G[Connexion : « connectez-vous avec votre mot de passe »]
    F -- Non --> H[Écran « Dernière étape » : numéro de mobile]
    H --> I[POST /auth/google/complete]
    I --> K[Nouveau compte locataire sans mot de passe]
    K --> E
```

| Route                             | Effet                                                                  |
|-----------------------------------|------------------------------------------------------------------------|
| `GET /auth/google`                | Redirige vers Google ; 404 si la connexion Google n'est pas configurée |
| `GET /auth/google/callback`       | Retour de Google, puis redirection vers l'application web              |
| `GET /auth/google/pending`        | Nom et e-mail fournis par Google (pré-remplissage)                     |
| `POST /auth/google/complete`      | Crée le compte avec le numéro saisi et ouvre la session ; 409 si le numéro est pris |

Redirections après le retour de Google (`FRONTEND_URL`) : `/` (connecté), `/inscription/google`
(numéro à saisir), ou `/connexion?erreur=…` avec `email-existant`, `email-non-verifie`,
`compte-suspendu` ou `google`.

Pourquoi pas de rattachement automatique à un compte existant de même adresse : cette adresse n'a pas
encore été vérifiée. Quelqu'un pourrait s'inscrire avec l'adresse d'autrui puis profiter du rattachement.
Le rattachement de Google depuis un compte connecté viendra avec la vérification des e-mails.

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
| `PATCH /users/me`            | Prénom, nom, e-mail (une nouvelle adresse repasse en « non vérifiée » ; l'e-mail ne peut pas être retiré) |
| `POST /users/me/phone/request-code` | Envoie un code SMS au numéro du compte ; 409 s'il est déjà vérifié |
| `POST /users/me/phone/verify` | Vérifie le code et marque le numéro comme vérifié                      |
| `POST /users/me/password`    | Change le mot de passe (actuel exigé) ou le définit (compte Google) ; ferme les autres sessions ; 5 erreurs en 15 min → 429 |
| `POST /users/me/roles/owner` | Devenir propriétaire (sans effet si déjà propriétaire)                    |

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
