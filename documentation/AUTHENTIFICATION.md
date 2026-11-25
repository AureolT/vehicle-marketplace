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
