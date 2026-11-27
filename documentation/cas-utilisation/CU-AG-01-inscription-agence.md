# CU-AG-01 — Inscription d'une agence

Une personne crée un compte, déclare son agence, choisit de la gérer elle-même ou de nommer un gérant, puis fournit ses documents. L'agence ne publie aucun véhicule tant qu'un administrateur ne l'a pas vérifiée.

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-AG-01 |
| Acteur principal | Le créateur de l'agence, qui en devient le titulaire |
| Acteurs secondaires | Le gérant invité (variante), l'administrateur de la plateforme, le service d'envoi de SMS |
| Objectif | Disposer d'un espace agence vérifié, prêt à publier des véhicules |
| Déclencheur | Clic sur « S'inscrire » puis choix « Je représente une agence », ou lien « Créer une agence » depuis un compte existant |
| Préconditions | Un numéro de mobile valide ; l'agence possède un RCCM et un IFU |
| Résultat attendu | Agence au statut Vérifiée, créateur avec le rôle Titulaire (et Gérant s'il gère lui-même) |
| Résultat minimal en cas d'échec | Compte créé en tant que locataire, agence au statut En attente de vérification, aucun véhicule visible |

## Parcours

```mermaid
flowchart LR
    A[Inscription<br/>nom, email, mot de passe] --> B[Code par e-mail<br/>adresse confirmée]
    B --> C[Profil : agence]
    C --> N[Mobile + code SMS<br/>numéro vérifié]
    N --> D[Agence créée<br/>titulaire, en attente]
    D --> E{Gère lui-même ?}
    E -- oui --> F[Titulaire + Gérant]
    E -- non --> G[Gérant invité<br/>accepte sous 7 jours]
    F --> H[Dossier du titulaire<br/>RCCM, IFU, pièce d'identité,<br/>compte de versement confirmé par SMS]
    G --> H
    H --> I{Admin valide ?}
    I -- oui --> J[Agence vérifiée<br/>véhicules publiables]
    I -- non --> K[Dossier rejeté<br/>motif envoyé]
    K --> H
```

## Scénario principal : le créateur gère lui-même

Exemple : Koffi, propriétaire de « Cotonou Auto Location », 8 véhicules.

**A. Compte personnel** (commun à toutes les inscriptions)

1. Koffi clique sur « S'inscrire ».
2. Il saisit prénom, nom, email (format vérifié) et un mot de passe, ou choisit Google. Aucun numéro n'est demandé à ce stade.
3. Le système envoie un code par e-mail ; Koffi le saisit. L'adresse est confirmée (avec Google, elle l'est déjà).
4. Le système ouvre le compte avec le rôle Locataire.

**B. Déclaration de l'agence**

5. À la question « Que souhaitez-vous faire ? », Koffi choisit « Je représente une agence ».
6. Comme une agence exige un titulaire joignable, le système lui demande son numéro de mobile (chiffres uniquement, indicatif +229 par défaut) et lui envoie un code par SMS ; Koffi le saisit. Le numéro est vérifié.
6 bis. Il saisit le nom de l'agence, la ville, l'adresse, le téléphone de contact (fixe accepté) et, s'il le souhaite, le logo.
7. Le système crée l'agence au statut En attente de vérification et attribue à Koffi le rôle Titulaire. Un badge « Titulaire — Cotonou Auto Location » apparaît dans son profil.
8. À la question « Gérerez-vous vous-même l'agence ? », Koffi répond Oui. Il devient aussi Gérant.

**C. Vérification**

9. Koffi téléverse le RCCM, l'attestation IFU et sa pièce d'identité.
10. Il renseigne le compte de versement (Mobile Money d'entreprise ou compte bancaire), confirmé par un code SMS.
11. Le système lui affiche « Dossier en cours d'examen ». En attendant, il peut préparer ses annonces, non visibles du public.
12. Un administrateur contrôle les documents et valide l'agence.
13. L'agence passe au statut Vérifiée. Koffi est prévenu dans l'application et par email ; ses annonces prêtes peuvent être publiées.

## Variante : le titulaire délègue à un gérant

Koffi répond Non à l'étape 8 : il confie la gestion quotidienne à Awa, sa responsable d'exploitation.

1. Koffi saisit le numéro de mobile d'Awa. Le système crée une invitation valable 7 jours et envoie un SMS à Awa.
2. Tant qu'Awa n'a pas accepté, Koffi garde toute la gestion de l'agence.
3. Awa ouvre le lien. Si elle n'a pas de compte, elle s'inscrit avec ce même numéro (inscription courte, sans la question « Que souhaitez-vous faire ? »).
4. Awa accepte l'invitation. Elle reçoit le rôle Gérant et arrive directement dans l'espace de l'agence.
5. Koffi est prévenu. Il reste Titulaire et garde seul le compte de versement, les relevés, la nomination du gérant et la fermeture de l'agence.
6. Les étapes 9 à 13 (vérification) restent à la charge de Koffi : seul le titulaire fournit le RCCM, l'IFU et le compte de versement.

| Action | Titulaire | Gérant |
| --- | --- | --- |
| Véhicules, tarifs, calendrier, réservations, états des lieux, chauffeurs | Oui | Oui |
| Informations publiques de l'agence (nom, logo, contact) | Oui | Oui |
| Documents de vérification (RCCM, IFU) | Oui | Non |
| Compte de versement, versements et relevés | Oui | Non |
| Nommer ou retirer le gérant, transférer la titularité | Oui | Non |
| Suspendre ou fermer l'agence | Oui | Non |

## Cas d'erreur et exceptions

| Étape | Situation | Réponse du système |
| --- | --- | --- |
| 2 | Email au mauvais format | « Saisissez une adresse email valide » sous le champ, envoi bloqué |
| 2 | Email déjà utilisé par un compte confirmé | Proposition de se connecter ou de réinitialiser le mot de passe |
| 2 | Email d'une inscription jamais confirmée | L'inscription est reprise ; un nouveau code est envoyé à l'adresse |
| 3 | Code e-mail faux | Nouvel essai ; au-delà du nombre d'essais autorisé, code annulé et nouveau code à demander |
| 3 | Code non reçu | Renvoi possible après un délai, nombre de renvois limité par heure |
| 3 | Connexion avant d'avoir saisi le code | Connexion refusée, nouveau code envoyé et écran de saisie du code |
| 6 | Lettre ou symbole dans le téléphone | Caractère refusé dès la frappe ; « Le numéro ne doit contenir que des chiffres » |
| 6 | Numéro déjà utilisé par un autre compte | Numéro refusé, sans révéler à qui il appartient |
| 6 | Code SMS faux ou non reçu | Nouvel essai, renvoi après un délai, nombre de renvois limité par heure |
| 6 | Plus de 5 agences déjà créées par ce compte | Création refusée avec un message explicatif |
| 9 | Document illisible, expiré ou au mauvais format | Fichier refusé à l'envoi (format, taille) ou rejeté par l'admin avec le motif |
| 12 | Dossier rejeté par l'admin | Agence reste En attente ; Koffi reçoit le motif et peut renvoyer les documents corrigés |
| 12 | Fraude suspectée (faux RCCM, identité non conforme) | Agence Suspendue, compte signalé, action tracée dans le journal d'audit |
| Variante 1 | Numéro du gérant invalide ou déjà invité | Invitation refusée ; une seule invitation en attente par numéro |
| Variante 3 | Invitation expirée (plus de 7 jours) | Lien inactif ; Koffi peut renvoyer une invitation |
| Variante 4 | Awa refuse l'invitation | Koffi est prévenu et garde la gestion |
| Variante | Plus de 20 invitations dans la journée | Invitation refusée jusqu'au lendemain (chaque invitation coûte un SMS) |

## Règles métier et sécurité

**Rôles attribués, toujours par le serveur**

| Moment | Rôle attribué |
| --- | --- |
| Création du compte (étape 4) | Locataire |
| Création de l'agence (étape 7) | Titulaire |
| Réponse Oui à « Gérerez-vous vous-même ? » (étape 8) | Gérant, en plus de Titulaire |
| Acceptation de l'invitation (variante, étape 4) | Gérant |

**Règles**

- Une agence a toujours exactement un titulaire ; il ne peut la quitter qu'après avoir transféré la titularité.
- Une agence non vérifiée n'a aucun véhicule visible du public et ne reçoit aucune réservation.
- Une personne non membre qui demande une agence en attente reçoit « introuvable » : son existence n'est révélée qu'à ses membres.
- Le formulaire d'inscription n'accepte aucun champ de rôle : personne ne peut se déclarer administrateur.
- Le changement du compte de versement exige un code SMS du titulaire et lui envoie une notification.
- Les documents (RCCM, IFU, pièce d'identité) sont stockés en privé, accessibles seulement au titulaire et aux administrateurs.
- Email et téléphone sont contrôlés dans le navigateur et sur le serveur ; le numéro est enregistré au format international.

**Journal d'audit**

Chaque étape sensible laisse une trace : création du compte, création de l'agence, attribution de rôle, invitation envoyée, acceptée, refusée ou annulée, documents envoyés, décision de l'administrateur, changement du compte de versement.

## Critères d'acceptation

- [ ] Après l'étape 8 (Oui), le profil affiche les badges Titulaire et Gérant, et le menu montre l'espace de l'agence.
- [ ] Une agence en attente n'apparaît dans aucune recherche et ses véhicules ne sont pas réservables.
- [ ] Un email sans @ ou un téléphone contenant une lettre est refusé dans le navigateur et par l'API (erreur 400).
- [ ] Une requête d'inscription contenant un champ de rôle n'attribue aucun rôle supplémentaire.
- [ ] Un gérant invité qui accepte arrive dans l'espace de l'agence sans passer par la question du profil.
- [ ] Un gérant ne peut ni voir ni modifier le compte de versement (erreur 403 sur l'API).
- [ ] Le dernier titulaire ne peut pas quitter l'agence sans transférer la titularité.
- [ ] Une invitation de plus de 7 jours ne peut plus être acceptée.
- [ ] Le dossier rejeté peut être corrigé et renvoyé, et le motif est visible par le titulaire.
- [ ] Chaque action listée dans le journal d'audit crée bien une entrée.
- [ ] Toutes les routes utilisées sont documentées dans Swagger.
