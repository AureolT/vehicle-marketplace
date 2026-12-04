# CU-BETA-01 — S'inscrire avec une invitation (bêta fermée)

Pendant la bêta fermée, seules les personnes invitées créent un compte. L'opératrice crée des codes
d'invitation et les remet aux propriétaires, aux agences et aux locataires de la bêta. Les règles sont dans
[`MISE_EN_PRODUCTION.md`](../MISE_EN_PRODUCTION.md), l'API et les réglages dans [`BETA.md`](../BETA.md).

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-BETA-01 |
| Acteur principal | Une personne invitée à la bêta |
| Acteurs secondaires | L'opératrice (rôle `ADMIN`), qui crée et suit les codes |
| Objectif | Ouvrir Dohoun à un groupe choisi, avec de vrais paiements, avant l'ouverture à tous |
| Déclencheur | « Créer un compte » (e-mail ou Google) quand `BETA_INVITE_ONLY=true` |
| Préconditions | Avoir reçu un code valide, ou une invitation d'agence (gérant, chauffeur) |
| Résultat attendu | Compte créé, une utilisation du code comptée |
| Résultat minimal en cas d'échec | Aucun compte créé ; le message dit comment obtenir un code |

## Parcours

```mermaid
flowchart LR
    A[Opératrice : nouveau code<br/>libellé, utilisations, expiration] --> B[Code remis<br/>à la personne]
    B --> C[Inscription : code saisi]
    C -- "e-mail" --> D[Compte créé<br/>code de confirmation]
    C -- "Google" --> E[Google] --> D
    C -- "code invalide" --> F[Refus<br/>« Pas de code ? Écrivez-nous »]
    G[Invitation d'agence<br/>gérant ou chauffeur] --> D
```

## Scénario principal

Exemple : l'opératrice invite les propriétaires rencontrés à Cotonou.

1. Dans l'administration, « Invitations », l'opératrice crée un code : libellé « Propriétaires Cotonou »,
   30 utilisations, expiration au 31 janvier. Le code est tiré au hasard (par exemple `DHN-7K4Q-2MXA`).
2. Elle le remet aux propriétaires (message, réunion).
3. Un propriétaire ouvre « Créer un compte » ; un champ « Code d'invitation » s'affiche au-dessus du
   formulaire, avec « Pas de code ? Écrivez-nous » et l'adresse de contact.
4. Il saisit le code avec ses informations ; l'API vérifie le code, crée le compte et compte une
   utilisation, dans la même transaction.
5. La suite est inchangée : code de confirmation par e-mail, puis l'espace compte.
6. Dans « Invitations », l'opératrice voit 1 utilisation sur 30 et les comptes créés avec ce code.

## Variantes

**A. Avec Google** : le code est saisi avant de partir vers Google ; il voyage dans l'état de la
connexion Google gardé par le serveur (comme la page demandée). À la création du compte au retour, le code
est vérifié et compté. S'il faut encore saisir le prénom et le nom, le code est vérifié dès le retour et
compté à la fin. Un compte Google déjà lié se connecte sans code ; une inscription par e-mail non
confirmée déjà admise est reprise sans code.

**B. Invitation d'agence** : une personne invitée comme gérant ou chauffeur par une agence crée son compte
sans code d'invitation en donnant le numéro invité : une invitation d'agence en attente pour ce numéro en
tient lieu. Le numéro reste à vérifier par SMS après l'inscription, pour accepter l'invitation.

**C. Réservation depuis une fiche** : un visiteur qui veut réserver est envoyé vers l'inscription ; il lui
faut aussi un code.

**D. Désactiver un code** : l'opératrice désactive un code avant son expiration (fuite, abus) ; les comptes
déjà créés ne changent pas.

**E. Ouverture à tous** : avec `BETA_INVITE_ONLY=false`, le champ disparaît et l'inscription ne demande plus
de code. Les codes restent consultables.

## Cas d'erreur et exceptions

| Étape | Situation | Réponse du système |
| --- | --- | --- |
| 4 | Code absent pendant la bêta | API 400 `INVITATION_REQUIRED`, « Un code d'invitation est nécessaire pendant la bêta. » |
| 4 | Numéro sans invitation d'agence en attente | API 400 `INVITATION_INVALID` |
| A | Code absent ou refusé au retour de Google | Retour à la connexion avec `erreur=invitation-requise` ou `invitation-invalide` |
| 4 | Code inconnu, désactivé, expiré ou épuisé | API 400 `INVITATION_INVALID`, même message dans tous les cas (« Code d'invitation invalide ou expiré. ») |
| 4 | Plus de 10 codes refusés par heure depuis une adresse IP | API 429 (`erreur=trop-de-tentatives` par Google) |
| 4 | Deux inscriptions prennent la dernière utilisation en même temps | Une seule passe ; l'autre reçoit `INVITATION_INVALID` |
| 1 | Libellé absent, utilisations hors de 1 à 1 000, expiration passée | API 400 |
| 1 | Compte sans rôle `ADMIN` | API 403 |

## Règles métier et sécurité

- Le code est tiré au hasard (au moins 40 bits) ; seule son empreinte est stockée, et il n'est montré
  qu'une fois à l'opératrice, à la création (elle peut le copier).
- Le message d'erreur ne dit pas si le code existe.
- Le code ne donne aucun droit particulier : le compte créé est un compte ordinaire.
- Les pages publiques restent visibles pendant la bêta mais portent `noindex` et `robots.txt` interdit
  l'indexation.

**Journal d'audit** : création et désactivation d'un code (libellé, utilisations, expiration), inscription
avec un code (libellé du code, jamais le code).

## Critères d'acceptation

- [x] Avec `BETA_INVITE_ONLY=true`, une inscription par e-mail ou par Google sans code valide est refusée, sans révéler si le code existe ; avec `false`, aucun code n'est demandé.
- [x] Un code valide crée le compte et compte une utilisation ; la dernière utilisation ne sert qu'une fois, même pour deux inscriptions simultanées.
- [x] Une invitation d'agence (gérant, chauffeur) crée le compte sans code ; un compte Google déjà lié se connecte sans code.
- [x] Seul un compte `ADMIN` crée, liste et désactive les codes ; le code n'est montré qu'à la création, et seule son empreinte est stockée.
- [x] Plus de 10 codes refusés par heure depuis une adresse sont refusés (429).
- [ ] Pendant la bêta, les pages publiques portent `noindex` et un bandeau « Bêta » avec l'adresse de contact. *(`noindex` et robots.txt faits en 10.5 ; bandeau en 10.6.)*
