# CU-DON-01 — Mes données : copie et suppression du compte

Chaque utilisateur obtient une copie de ses données et peut supprimer son compte depuis l'espace compte,
comme le prévoit le Code du numérique du Bénin (droits d'accès et d'effacement). Les durées de
conservation sont dans [`MISE_EN_PRODUCTION.md`](../MISE_EN_PRODUCTION.md).

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-DON-01 |
| Acteur principal | Tout utilisateur connecté (locataire, propriétaire, membre d'une agence) |
| Acteurs secondaires | L'opératrice (demandes reçues hors de l'application) |
| Objectif | Savoir ce que Dohoun conserve sur soi, et partir en effaçant ce qui n'a pas à être gardé |
| Déclencheur | « Mes données » dans l'espace compte |
| Préconditions | Être connecté |
| Résultat attendu | Archive de ses données téléchargée, ou compte supprimé et données personnelles effacées ou anonymisées |
| Résultat minimal en cas d'échec | Rien n'est effacé ; le message dit ce qui bloque |

## Parcours

```mermaid
flowchart TD
    A[Mes données] --> B[Demander une copie]
    B --> C[Archive préparée<br/>en arrière-plan]
    C --> D[E-mail : archive prête<br/>lien valable 7 jours]
    A --> E[Supprimer mon compte]
    E --> F{Réservation, litige,<br/>versement ou dette en cours ?}
    F -- Oui --> G[Refus : ce qui bloque]
    F -- Non --> H[Confirmation :<br/>mot de passe ou code e-mail]
    H --> I[Sessions fermées<br/>annonces retirées]
    I --> J[Effacement et anonymisation<br/>sous 30 jours]
```

## Scénario principal : copie des données

1. Dans « Mes données », l'utilisateur clique sur « Demander une copie de mes données ».
2. L'API prépare une archive ZIP en arrière-plan : un fichier JSON lisible (profil, vérifications, véhicules,
   réservations, paiements et virements, contrats, états des lieux, avis écrits et reçus, signalements,
   litiges et messages, notifications, choix des e-mails, connexions récentes) et ses fichiers (pièces
   d'identité, photos, contrats en PDF).
3. Quand l'archive est prête, un e-mail et une notification le disent ; « Mes données » propose de la
   télécharger. Le lien est valable **7 jours**, puis l'archive est effacée.

## Scénario : suppression du compte

1. L'utilisateur clique sur « Supprimer mon compte » ; l'écran dit ce qui sera effacé et ce qui sera gardé
   (pièces comptables, sous forme anonymisée) et pendant combien de temps.
2. L'API vérifie qu'il n'a ni réservation à venir ou en cours, ni litige ouvert, ni versement en attente,
   ni dette, et qu'il n'est pas titulaire d'une agence qui a encore des membres.
3. Il confirme avec son mot de passe (ou, pour un compte Google sans mot de passe, un code envoyé par
   e-mail).
4. L'API ferme ses sessions, retire ses annonces de la recherche, refuse ou retire ses demandes en attente,
   et passe le compte « supprimé » : la connexion n'est plus possible.
5. Sous **30 jours**, une tâche planifiée efface les données personnelles (nom, e-mail, téléphone, mot de
   passe, comptes Google liés, comptes de versement, pièces d'identité et selfie) et anonymise le reste : les avis
   et messages encore visibles des autres parties portent « Ancien membre ». Les réservations, paiements,
   virements et contrats sont conservés 10 ans, rattachés au compte anonymisé.
6. Un e-mail confirme la demande de suppression, à l'adresse encore connue.

## Variantes

**A. Changement d'avis** : pendant les 30 jours, une connexion n'est pas possible ; l'utilisateur écrit au
contact et l'opératrice peut annuler la suppression tant que l'effacement n'a pas eu lieu.

**B. Demande hors de l'application** : une personne écrit pour exercer ses droits ; l'opératrice vérifie son
identité et lance la copie ou la suppression depuis la fiche du compte. L'action est journalisée.

**C. Titulaire d'une agence** : il transfère d'abord la titularité (fonction existante) ou retire les membres.

## Cas d'erreur et exceptions

| Étape | Situation | Réponse du système |
| --- | --- | --- |
| Copie 1 | Une copie déjà en préparation, ou plus d'une demande par 24 heures | API 409 ou 429 |
| Suppression 2 | Réservation à venir ou en cours, litige ouvert, versement en attente, dette | API 409 avec la liste de ce qui bloque |
| Suppression 2 | Titulaire d'une agence qui a encore des membres | API 409 |
| Suppression 3 | Mot de passe ou code faux | API 400 ; 5 essais au plus, comme la connexion |
| Copie 3 | Lien expiré ou demandé par un autre compte | API 404 |

## Règles métier et sécurité

- L'archive ne contient que les données de l'utilisateur : rien sur l'autre partie au-delà de ce qu'il voit
  déjà dans l'application (prénom et initiale, messages échangés).
- L'archive est privée, lue par un lien signé, et effacée après 7 jours.
- Un compte supprimé ne peut plus servir à se connecter ; son adresse e-mail et son numéro redeviennent
  libres après l'effacement.
- L'effacement des fichiers retire aussi les copies du stockage ; elles disparaissent des sauvegardes à leur
  rotation (12 mois au plus).

**Journal d'audit** : demande de copie, téléchargement, demande de suppression, annulation, effacement
effectué (sans données personnelles).

## Critères d'acceptation

Côté API en 10.4, écrans en 10.6 ([`DONNEES_PERSONNELLES.md`](../DONNEES_PERSONNELLES.md)).

- [x] Depuis « Mes données », l'utilisateur demande une copie, la voit en préparation puis la télécharge par un lien signé ; une seule copie en préparation et une par 24 heures.
- [x] La suppression dit ce qui est effacé et gardé, refuse avec la liste de ce qui bloque, et se confirme par le mot de passe ou un code e-mail ; la connexion est ensuite refusée.
- [x] L'opératrice prépare une copie, supprime un compte à la demande de la personne avec un motif, et annule la suppression tant que l'effacement n'a pas eu lieu.
- [x] Les données personnelles sont effacées 30 jours après la suppression ; les pièces comptables restent, anonymisées, et les purges suivent les durées de conservation.

- [x] Un utilisateur connecté obtient une archive de ses seules données (JSON et fichiers), préparée en arrière-plan, téléchargeable 7 jours par un lien signé ; une demande au plus par 24 heures.
- [x] La suppression est refusée (409) tant qu'une réservation, un litige, un versement ou une dette est en cours, avec ce qui bloque.
- [x] La suppression demande le mot de passe ou un code e-mail, ferme les sessions, retire les annonces et les demandes en attente, et bloque la connexion.
- [x] Sous 30 jours, les données personnelles et les fichiers d'identité sont effacés ; avis et messages restants portent « Ancien membre » ; les pièces comptables restent, anonymisées.
- [x] Les purges planifiées appliquent les durées de conservation (photos d'états des lieux, litiges, journaux).
- [x] Chaque demande et chaque effacement est journalisé, sans données personnelles.
