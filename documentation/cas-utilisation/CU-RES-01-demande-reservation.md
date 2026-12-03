# CU-RES-01 — Demande de réservation

Un locataire choisit un véhicule et des dates, vérifie le prix, puis envoie une demande au propriétaire ou à l'agence. Il ne paie rien à ce stade : il paiera seulement si la demande est acceptée (voir [CU-RES-02](CU-RES-02-reponse-demande.md)).

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-RES-01 |
| Acteur principal | Le locataire |
| Acteurs secondaires | Le propriétaire particulier, ou le titulaire et les gérants de l'agence (destinataires de la demande) |
| Objectif | Transmettre une demande ferme, au prix connu d'avance, sur des dates possibles |
| Déclencheur | Clic sur « Réserver » sur la fiche d'une annonce, dates et option chauffeur choisies |
| Préconditions | Annonce publiée ; dates libres et conformes aux règles de l'annonce (préavis, durées minimale et maximale) |
| Résultat attendu | Demande au statut En attente (`PENDING`), destinataires prévenus, délai de réponse affiché |
| Résultat minimal en cas d'échec | Aucune demande créée ; dates, option chauffeur et message conservés pour réessayer |

## Parcours

```mermaid
flowchart LR
    A[Fiche de l'annonce<br/>dates, chauffeur] --> B{Connecté ?}
    B -- non --> C[Inscription minimale<br/>retour à la réservation]
    B -- oui --> D{Numéro, identité,<br/>permis vérifiés ?}
    C --> D
    D -- non --> E[Compléter ce qui manque<br/>retour à la réservation]
    E --> D
    D -- oui --> F[Récapitulatif<br/>prix figé, caution, message]
    F --> G[Demande envoyée<br/>réponse sous 24 h]
```

## Scénario principal

Exemple : Rodrigue veut le Toyota RAV4 de « Cotonou Auto Location » du 12 au 18 décembre (7 jours), sans chauffeur.

1. Sur la fiche de l'annonce, Rodrigue choisit ses dates et l'option « Je conduis moi-même ». Le prix total des dates s'affiche (même calcul que la recherche).
2. Il clique sur « Réserver ».
3. Il est déjà connecté et son compte remplit les conditions : e-mail confirmé, numéro vérifié, identité vérifiée, permis vérifié (il conduit lui-même).
4. Le système affiche le récapitulatif : véhicule, dates, lieu de remise (quartier de l'annonce), détail du prix (durée × prix par jour, réduction, supplément chauffeur), prix de la location, caution indiquée à part, rappel des délais (réponse sous 24 h, paiement sous 12 h après l'accord, annulation gratuite jusqu'à 48 h avant le départ).
5. Il écrit un message facultatif au propriétaire (500 caractères au plus).
6. Il clique sur « Envoyer la demande ».
7. Le système vérifie de nouveau les règles et les dates, **fige le prix** (chaque ligne du détail, la caution et le taux de commission du moment sont enregistrés en francs CFA entiers), crée la demande avec une référence lisible et fixe la date limite de réponse.
8. Le titulaire et les gérants de l'agence reçoivent une notification dans l'application et un e-mail « Nouvelle demande de réservation ».
9. Rodrigue voit l'écran « Demande envoyée » avec l'heure limite de réponse et la demande apparaît dans « Mes réservations ».

## Variantes

**A. Le locataire n'est pas connecté** (étape 3)

1. Le système ouvre l'inscription minimale : nom, e-mail et code envoyé par e-mail, mot de passe ou Google. Aucune question sur le profil.
2. Après l'inscription (ou la connexion), il revient automatiquement à la réservation avec le véhicule, les dates, l'option chauffeur et le message conservés.

**B. Une condition manque** (étape 3)

Le récapitulatif liste ce qui manque, chaque ligne avec un lien vers la bonne page, et le bouton d'envoi reste désactivé :

| Condition | Quand elle est exigée | Où la compléter |
| --- | --- | --- |
| Numéro de mobile vérifié par SMS | Toujours | Numéro et code SMS, sans quitter la réservation |
| Identité vérifiée (pièce et selfie) | Toujours | Page de vérification, retour à la réservation ensuite |
| Permis vérifié | Seulement si le locataire conduit lui-même | Page de vérification, retour à la réservation ensuite |

Tant que la vérification d'identité ou de permis est en cours d'examen, la demande ne peut pas être envoyée ; le récapitulatif l'indique et la réservation en cours reste enregistrée dans le navigateur.

**C. Location avec chauffeur**

Le locataire choisit « Avec chauffeur » sur une annonce qui le propose. Le supplément par jour s'ajoute au prix et le permis n'est pas exigé.

## Cas d'erreur et exceptions

| Étape | Situation | Réponse du système |
| --- | --- | --- |
| 1 | Dates trop proches (préavis), trop courtes ou trop longues | Dates refusées dans le calendrier, message rappelant la règle de l'annonce ; l'API répond 422 |
| 1 | Dates déjà bloquées (indisponibilité ou réservation acceptée) | Jours non cliquables ; l'API répond 409 |
| 1 | Départ le jour même (annonce sans préavis) : minuit est déjà passé | Date refusée, API 422 |
| 1 | Option chauffeur non proposée par l'annonce | Option absente de l'écran ; l'API répond 422 |
| 6 | Annonce dépubliée, suspendue ou supprimée entre-temps | « Ce véhicule n'est plus disponible », API 404 |
| 6 | Dates prises entre l'affichage et l'envoi | « Ces dates viennent d'être réservées », API 409, dates conservées |
| 6 | Le locataire est le propriétaire du véhicule, ou membre de l'agence qui le loue | Demande refusée, API 403 |
| 6 | Le locataire a déjà une demande en attente ou acceptée sur ce véhicule pour des dates qui chevauchent | « Vous avez déjà une demande pour ces dates », API 409 |
| 6 | Déjà 5 demandes en attente sur le compte | Demande refusée jusqu'à ce qu'une réponse arrive, API 429 |
| 6 | Prix changé par le propriétaire entre l'affichage et l'envoi | Le nouveau prix est affiché et doit être revu avant l'envoi ; API 409 si le prix attendu envoyé par l'écran ne correspond plus |
| 6 | Condition de vérification manquante (requête envoyée directement à l'API) | API 403 avec la liste des conditions manquantes |

## Règles métier et sécurité

- **Délai de réponse** : 24 h après l'envoi, ramené au début du jour de départ (heure du Bénin) si celui-ci arrive plus tôt.
- **Une demande ne bloque pas les dates** : plusieurs locataires peuvent demander les mêmes jours ; seule l'acceptation les bloque (voir [CU-RES-02](CU-RES-02-reponse-demande.md)).
- **Prix figé** : le prix calculé à l'envoi ne change plus, même si le propriétaire modifie ses tarifs. Il est calculé par le serveur, jamais repris d'un montant envoyé par le navigateur.
- **Aucun frais côté locataire** : il paiera le prix de la location et la caution, rien d'autre.
- La plaque d'immatriculation et le téléphone du propriétaire ou de l'agence ne sont montrés qu'une fois la réservation payée ([CU-PAI-01](CU-PAI-01-paiement-reservation.md)) ; le lieu exact de remise se convient ensuite entre les parties.
- Le message au propriétaire est du texte brut, affiché sans interprétation HTML.
- Seul le serveur décide des conditions ; masquer le bouton ne suffit pas.

**Journal d'audit** : création de la demande (locataire, véhicule, dates, prix figé).

## Critères d'acceptation

Vérifiés à la clôture de la phase 5 (tâche 5.9). API : `backend/test/bookings-request.e2e-spec.ts` et `bookings-model.e2e-spec.ts` ; écran : `frontend/src/app/compte/reserver/[id]/booking-request.test.tsx` ; dans le navigateur, inscription depuis la fiche puis retour au récapitulatif avec les dates et le message : `e2e/tests/booking.spec.ts` ; Swagger : `backend/test/openapi.e2e-spec.ts`.

- [x] Un locataire vérifié envoie une demande valide : statut En attente, prix figé enregistré en entiers, délai de réponse correct, notification et e-mail aux destinataires.
- [x] Le prix enregistré est identique à celui de la recherche pour les mêmes dates et options, et ne change pas si le propriétaire modifie ses tarifs ensuite.
- [x] Un locataire sans numéro vérifié, sans identité vérifiée, ou sans permis vérifié alors qu'il conduit lui-même reçoit 403 avec la liste des conditions manquantes.
- [x] Une location avec chauffeur ne demande pas le permis.
- [x] Des dates qui ne respectent pas le préavis ou les durées de l'annonce sont refusées (422).
- [x] Des dates qui chevauchent une indisponibilité ou une réservation acceptée sont refusées (409).
- [x] Deux locataires peuvent envoyer une demande sur les mêmes dates.
- [x] Un propriétaire ou un membre de l'agence ne peut pas réserver son propre véhicule (403).
- [x] Une sixième demande en attente est refusée (429).
- [x] Un visiteur non connecté qui clique sur « Réserver » s'inscrit puis revient au récapitulatif avec ses dates, son option et son message.
- [x] Le corps de la requête n'accepte aucun montant : un prix envoyé par le navigateur n'est jamais enregistré.
- [x] Toutes les routes utilisées sont documentées dans Swagger.
