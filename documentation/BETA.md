# Bêta fermée

Codes d'invitation, inscription réservée aux invités et pages exclues des moteurs de recherche
(tâche 10.5). Le parcours est décrit dans [`CU-BETA-01`](cas-utilisation/CU-BETA-01-invitation.md), le
cadre de la bêta dans [`MISE_EN_PRODUCTION.md`](MISE_EN_PRODUCTION.md). Le code est dans `backend/src/beta`.

## Réglages

| Variable | Où | Rôle |
| --- | --- | --- |
| `BETA_INVITE_ONLY` | API (`api.env`) | `true` : un code est demandé pour créer un compte. `false` par défaut ; `true` en production pendant la bêta |
| `CONTACT_EMAIL` | API (`api.env`) | Adresse affichée pour demander une invitation ou signaler un problème (facultative) |
| `ALLOW_INDEXING` | Site (`.env` de la pile) | `true` : pages ouvertes aux moteurs de recherche. Toute autre valeur les en exclut |

Passer à l'ouverture à tous : `BETA_INVITE_ONLY=false` et `ALLOW_INDEXING=true`, puis redémarrer l'API et
le site (`docker compose up -d`). Aucune nouvelle image n'est nécessaire.

## API

| Méthode | Chemin | Rôle |
| --- | --- | --- |
| `GET` | `/api/v1/beta` | Public : `{ inviteOnly, contactEmail }`, pour afficher le champ du code et le bandeau |
| `GET` | `/api/v1/admin/invitations` | Opératrice : codes, du plus récent au plus ancien, avec leur état |
| `POST` | `/api/v1/admin/invitations` | Opératrice : créer un code `{ label, maxUses, expiresAt }` ; **le code n'est renvoyé qu'ici** |
| `GET` | `/api/v1/admin/invitations/{id}` | Opératrice : un code et les comptes créés avec lui |
| `POST` | `/api/v1/admin/invitations/{id}/disable` | Opératrice : désactiver un code ; les comptes déjà créés ne changent pas |

États d'un code : `ACTIVE`, `DISABLED` (désactivé), `EXPIRED` (date passée), `USED_UP` (toutes les
utilisations consommées). Un code sert de 1 à 1 000 fois et 365 jours au plus.

**Inscription** pendant la bêta :

- par e-mail, `POST /api/v1/auth/signup` accepte `invitationCode`, ou `invitationPhone` pour une personne
  invitée par une agence ;
- par Google, `GET /api/v1/auth/google?invitation=…` (ou `invitationPhone=…`) ; le code n'est utilisé que
  si la connexion crée un compte.

| Situation | Réponse |
| --- | --- |
| Ni code ni numéro | 400 `INVITATION_REQUIRED` ; par Google, `/connexion?erreur=invitation-requise` |
| Code inconnu, désactivé, expiré ou épuisé ; numéro sans invitation d'agence en attente | 400 `INVITATION_INVALID`, même message quel que soit le cas ; par Google, `erreur=invitation-invalide` |
| 10 codes refusés dans l'heure depuis la même adresse IP | 429 ; par Google, `erreur=trop-de-tentatives` |

## Règles

- **Format** : `DHN-XXXX-XXXX`, 8 caractères en base 32 de Crockford (40 bits tirés au hasard). La saisie
  accepte minuscules, espaces, tirets, l'absence du préfixe et les confusions O/0, I/L/1.
- **Stockage** : empreinte HMAC-SHA256 du code avec `OTP_SECRET`, et ses 4 derniers caractères pour le
  reconnaître dans la liste. Changer `OTP_SECRET` rend les codes existants inutilisables.
- **Consommation** : dans la transaction qui crée le compte, par une mise à jour conditionnelle
  (« utilisations < maximum, non désactivé, non expiré »). Deux inscriptions qui visent la dernière
  utilisation : une seule passe.
- **Sans nouveau code** : un compte Google déjà lié qui se connecte ; une inscription par e-mail non
  confirmée, déjà admise, reprise par une nouvelle inscription ou par Google.
- **Google sans prénom ni nom** : le code est vérifié au retour de Google, avant l'écran qui les demande,
  puis consommé à la création du compte. S'il a été épuisé entre-temps, la création échoue (400).
- **Invitation d'agence** : une invitation en attente (ni acceptée, refusée, retirée ni expirée) pour le
  numéro donné dispense de code. Le compte ne porte alors aucun code. Le numéro n'est pas vérifié à
  l'inscription : quelqu'un qui le connaît peut créer un compte ordinaire, sans pouvoir accepter
  l'invitation (risque accepté, [`SECURITE.md`](SECURITE.md#bêta-fermée-phase-10)).
- Le code ne donne aucun droit : le compte créé est un compte locataire ordinaire.

## Écrans (tâche 10.6)

| Écran | Chemin | Contenu |
| --- | --- | --- |
| Inscription | `/inscription` | Pendant la bêta, champ « Code d'invitation » au-dessus du formulaire, pré-rempli par le lien `/inscription?invitation=DHN-…` ; « Invité par une agence ? Utiliser mon numéro » le remplace par le numéro invité. « Continuer avec Google » emporte le code ou le numéro. Refus affiché sous le champ ; « Pas de code ? Écrivez-nous » avec `CONTACT_EMAIL` |
| Connexion | `/connexion` | Messages pour `erreur=invitation-requise`, `invitation-invalide` et `trop-de-tentatives` au retour de Google |
| Bandeau | toutes les pages | « Bêta privée · Dohoun est en test à Cotonou, sur invitation », avec l'adresse de contact |
| Invitations | `/compte/administration/invitations` | Voir [`ADMINISTRATION.md`](ADMINISTRATION.md#écrans-tâches-94-à-97) |

L'état de la bêta est lu par le serveur du site (`GET /api/v1/beta`, gardé une minute) : changer
`BETA_INVITE_ONLY` ne demande pas de recompiler le site. Si l'API ne répond pas, le champ apparaît quand
l'inscription le demande (`INVITATION_REQUIRED`).

## Moteurs de recherche

Tant que `ALLOW_INDEXING` ne vaut pas `true` :

- chaque page porte `X-Robots-Tag: noindex, nofollow` (`frontend/src/proxy.ts`) ;
- `/robots.txt` répond `Disallow: /` (`frontend/src/app/robots.txt/route.ts`, lu à chaque requête).

À l'ouverture, robots.txt laisse passer les pages publiques et ferme l'espace compte, la connexion,
l'inscription, les maquettes et le design system.

## Journal d'audit

`admin.invitation.created` (libellé, utilisations, expiration), `admin.invitation.disabled` (libellé,
utilisations consommées). L'inscription (`auth.signup`, `auth.signup.restarted`) note comment le compte a
été admis : `admission` vaut `code` (avec `invitationLabel`), `agency` ou `existing`. Le code lui-même
n'apparaît jamais dans le journal.
