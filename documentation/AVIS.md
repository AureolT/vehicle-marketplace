# Avis et notifications (phase 8)

Après une location, le locataire et le loueur se notent l'un l'autre ; les avis rendent la confiance
visible sur les annonces et les profils. La phase 8 complète aussi les notifications : rappels avant
chaque échéance de la réservation, e-mails mis en forme, choix des e-mails facultatifs. Parcours
détaillés, erreurs et critères d'acceptation :
[CU-AVI-01 Laisser un avis](cas-utilisation/CU-AVI-01-laisser-avis.md),
[CU-AVI-02 Consulter les avis et les profils](cas-utilisation/CU-AVI-02-consulter-avis.md),
[CU-AVI-03 Signaler un avis](cas-utilisation/CU-AVI-03-signaler-avis.md),
[CU-NOT-01 Rappels et choix des e-mails](cas-utilisation/CU-NOT-01-rappels-preferences.md).

```mermaid
flowchart LR
    A[Location terminée] --> B[Invitation à laisser un avis<br/>locataire et loueur]
    B --> C{Les deux ont écrit ?}
    C -- oui --> D[Les deux avis publiés<br/>en même temps]
    C -- "non, 14 jours passés" --> E[L'avis écrit est publié<br/>l'autre ne peut plus écrire]
    B -- "7 jours sans avis" --> F[Rappel]
    D --> G[Annonce, profil public,<br/>profil du locataire]
    E --> G
    G -- "signalé" --> H[Examen par l'opératrice<br/>phase 9]
```

## Décisions (3 décembre 2026)

Les délais sont des **réglages** qu'on peut changer sans toucher au code ; ce sont des choix de départ, à
revoir avec l'usage.

| Sujet | Décision |
| --- | --- |
| Qui peut écrire | Les deux parties d'une location **terminée** après un état des lieux de départ signé (la location a eu lieu). Côté loueur : le propriétaire particulier, ou le titulaire ou un gérant de l'agence ; jamais le chauffeur. Un avis par côté et par réservation |
| Délai pour écrire | **14 jours** après la fin de la location (`completed_at`) ; ensuite, plus d'avis possible |
| Avis du locataire | Note générale de 1 à 5 étoiles, et trois notes de 1 à 5 : état du véhicule, ponctualité de la remise, communication ; commentaire facultatif (1 000 caractères au plus) |
| Avis du loueur | Note générale, et trois notes : soin du véhicule, ponctualité (remise et retour), communication ; commentaire facultatif |
| Publication | **À l'aveugle** : les deux avis sont publiés ensemble dès que le second est envoyé ; sinon, celui qui est écrit est publié à la fin des 14 jours. Personne ne lit l'avis de l'autre avant d'avoir écrit le sien |
| Modification | Un avis envoyé n'est plus modifiable ni supprimable par son auteur |
| Ce qui est montré | L'auteur en prénom et initiale (ou le nom de l'agence), le mois de la location, les notes et le commentaire. Jamais le prix, les dates exactes ni le véhicule d'une autre annonce dans un avis sur une annonce |
| Avis sur le loueur | **Publics** : sur la fiche de l'annonce (avis de ce véhicule) et sur le profil public du propriétaire ou de l'agence (tous ses véhicules) |
| Avis sur le locataire | **Non publics** : montrés au locataire lui-même et aux loueurs qui reçoivent une demande de sa part |
| Note moyenne | Moyenne des notes générales, arrondie au dixième, montrée à partir de **3 avis publiés** ; avant, « Nouveau » et les avis eux-mêmes |
| Commentaire | Refusé s'il contient un numéro de téléphone, une adresse e-mail ou un lien (400) : les échanges passent par la plateforme |
| Signalement | La personne notée, ou tout compte connecté pour un avis public, signale un avis avec un motif (propos injurieux, données personnelles, hors sujet, faux avis). Un signalement par compte et par avis. L'avis reste visible jusqu'à la décision de l'opératrice (écran en phase 9) |
| Réponse à un avis | Hors MVP (voir la [`ROADMAP`](../project-management/ROADMAP.md)) |
| Rappels de la réservation | Dans l'application et par e-mail : au loueur **6 h** avant l'expiration d'une demande sans réponse ; au locataire **3 h** avant la fin du délai de paiement ; aux deux la **veille du départ à 18 h** ; aux deux le **dernier jour à 8 h** (heure du Bénin) |
| SMS | Aucun nouvel envoi : le SMS reste réservé aux codes (coût, pompage). Les rappels passent par l'application et l'e-mail |
| E-mails | Mis en forme (HTML avec le logo, un bouton vers la page concernée), avec une version texte |
| Choix des e-mails | Deux familles facultatives, activées par défaut, désactivables dans le compte et par un lien en bas de chaque e-mail : **rappels** et **avis**. Les autres e-mails (compte et sécurité, réservations, paiements, états des lieux) partent toujours. La notification dans l'application est toujours enregistrée |

## API des avis (tâche 8.2)

Swagger, groupe « Avis ». Réservées au locataire et au loueur (propriétaire, titulaire ou gérant) : 404
pour les autres comptes et pour le chauffeur.

| Route | Rôle |
| --- | --- |
| `GET /api/v1/bookings/{id}/reviews` | Côté du compte (`RENTER` ou `OWNER`), qui il note (`subject`), `writable` et `writeBy`, son avis (`mine`, publié ou non) et celui de l'autre partie (`theirs`) une fois publié seulement |
| `POST /api/v1/bookings/{id}/reviews` | Envoie l'avis : `rating`, `vehicleRating`, `punctualityRating`, `communicationRating` (1 à 5), `comment` facultatif (1 000 caractères, sans coordonnées ni lien : 400). 409 `REVIEW_NOT_OPEN` avant la fin de la location, `REVIEW_CLOSED` après le délai, `REVIEW_ALREADY_SENT` au second avis d'un même côté |

Un avis montré (`Review`) porte l'auteur (prénom et initiale, ou nom de l'agence), le mois de la location
(`period`), les notes, le commentaire (le passage masqué par l'opératrice le remplace, phase 9) et la date
de publication.

**Publication** (`ReviewsService`), sous le verrou de la réservation : l'envoi du second avis publie les
deux ; les délais sont programmés dans la file `payments` (`review-deadline`) quand la location se
termine, et rattrapés par son balayage toutes les 2 minutes :

| Moment | Effet |
| --- | --- |
| Fin de la location | Invitation des deux parties (`REVIEW_INVITATION`), dans la transaction qui termine la location |
| Fin + 7 jours | Rappel à chaque côté qui n'a pas écrit (`REVIEW_REMINDER`), une fois (`booking_reminders`) |
| Envoi du second avis | Les deux avis publiés ; les deux parties prévenues (`REVIEW_PUBLISHED`) |
| Fin + 14 jours | L'avis écrit est publié seul : « Votre avis est publié » à son auteur, « Nouvel avis » à la personne notée ; l'autre côté ne peut plus écrire |

**Journal d'audit** : `review.submitted` (côté, note générale), `review.published` (nombre, ensemble ou à
l'échéance).

## Réglages

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `REVIEW_WINDOW_DAYS` | 14 | Jours après la fin de la location pour écrire un avis ; un avis seul est publié à la fin |
| `REVIEW_REMINDER_DAYS` | 7 | Jours après la fin de la location où un rappel part à qui n'a pas écrit |
| `REVIEW_MIN_FOR_AVERAGE` | 3 | Avis publiés nécessaires pour montrer une note moyenne |
| `BOOKING_RESPONSE_REMINDER_HOURS` | 6 | Heures avant l'expiration d'une demande où le loueur est relancé |
| `PAYMENT_REMINDER_HOURS` | 3 | Heures avant la fin du délai de paiement où le locataire est relancé |
| `DEPARTURE_REMINDER_HOUR` | 18 | Heure (Bénin) du rappel la veille du départ |
| `RETURN_REMINDER_HOUR` | 8 | Heure (Bénin) du rappel le dernier jour de location |

## Notifications ajoutées

| Événement | Destinataire | Famille |
| --- | --- | --- |
| Location terminée : invitation à laisser un avis | Locataire ; propriétaire, ou titulaire et gérants | Avis |
| 7 jours sans avis | Qui n'a pas écrit | Rappels |
| Avis publiés | L'auteur (« Votre avis est en ligne ») et la personne notée (« Nouvel avis ») | Avis |
| Avis signalé | Personne (l'opératrice le voit dans son espace, phase 9) | — |
| Demande sans réponse, 6 h avant l'expiration | Propriétaire, ou titulaire et gérants | Rappels |
| Paiement attendu, 3 h avant la fin du délai | Locataire | Rappels |
| Veille du départ | Locataire (lieu de remise, contact du loueur) ; propriétaire, ou titulaire, gérants et chauffeur affecté (état des lieux à faire) | Rappels |
| Dernier jour de location | Locataire et loueur (retour du véhicule, état des lieux de retour) | Rappels |

## Tâches

| Tâche | Contenu |
| --- | --- |
| 8.0 | Cas d'utilisation, décisions et réglages (ce document) |
| 8.1 | Modèle de données : avis, signalements, choix des e-mails |
| 8.2 | Avis côté API : écriture, publication à l'aveugle, invitations et rappels, notes moyennes |
| 8.3 | Profils publics et signalement côté API : profil du propriétaire et de l'agence, avis d'une annonce, avis sur un locataire |
| 8.4 | Notifications côté API : rappels de la réservation, e-mails mis en forme, choix des e-mails et désinscription |
| 8.5 | Écrans pour laisser un avis (locataire et loueur) |
| 8.6 | Écrans des avis : fiche de l'annonce, profil public, avis sur le locataire, signalement |
| 8.7 | Écrans des notifications : choix des e-mails, désinscription en un clic |
| 8.8 | Tests des critères d'acceptation, parcours dans le navigateur, documentation et clôture (v0.8.0) |
