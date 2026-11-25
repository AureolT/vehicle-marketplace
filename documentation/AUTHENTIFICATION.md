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
