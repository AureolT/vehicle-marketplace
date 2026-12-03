# Paiements et versements

Règles métier validées, appliquées en phase 6. Les cas d'utilisation détaillés sont
[CU-PAI-01](cas-utilisation/CU-PAI-01-paiement-reservation.md) (paiement),
[CU-PAI-02](cas-utilisation/CU-PAI-02-remboursement.md) (remboursement),
[CU-PAI-03](cas-utilisation/CU-PAI-03-versement.md) (versement) et
[CU-PAI-04](cas-utilisation/CU-PAI-04-compte-versement.md) (compte de versement).

**Les décisions de ce document peuvent changer** (décision du 2 décembre 2026) : ce qui est susceptible de
bouger (agrégateur, qui paie les frais, taux, délais, plafonds) est un **réglage** de la configuration du
serveur, pas une règle écrite dans le code. Voir « Réglages » plus bas.

## Principe : 100 % au départ de la location

1. Le client paie **la totalité** (prix de la location et caution) sur la plateforme **une fois sa demande
   acceptée** par le propriétaire ou l'agence, dans les **12 heures** qui suivent l'accord (Mobile Money MTN,
   Moov, Celtiis ou carte). Sans paiement dans ce délai, la réservation expire et les dates sont libérées.
   Voir [`RESERVATIONS.md`](RESERVATIONS.md).
2. Les fonds sont conservés par la plateforme **jusqu'au départ de la location uniquement**.
3. Au départ confirmé, le bénéficiaire (agence ou propriétaire particulier) reçoit **100 % du montant net**,
   automatiquement.

```mermaid
flowchart LR
    A[Demande acceptée<br/>paiement total] --> B[Fonds conservés]
    B --> C{Départ confirmé ?}
    C -- "état des lieux signé<br/>par les deux parties" --> D[Versement 100 % du net<br/>commission prélevée]
    C -- "annulation, refus,<br/>véhicule non fourni" --> E[Remboursement du client<br/>selon la politique d'annulation]
    D --> F{Problème après le départ ?}
    F -- oui --> G[Montant retenu sur les<br/>versements suivants]
```

## Calcul du montant versé

```text
net = prix de la location − commission de la plateforme
      − frais du virement (seulement si PAYOUT_FEES_PAID_BY = BENEFICIARY)
prix de la location = durée × tarif − réductions + option chauffeur
```

- La **commission** est de **10 % du prix de la location** au lancement, pour les agences comme pour les
  particuliers. Le taux reste configurable (et pourra différer entre agences et particuliers). Elle est
  prélevée **au moment du versement**.
- **Frais de l'agrégateur** : au lancement, **aucun frais n'est facturé au locataire** ni retenu au
  bénéficiaire ; la plateforme les paie sur sa commission. Qui les paie est un réglage (voir « Frais »).
- Tous les montants sont des **entiers en francs CFA (XOF)**, jamais des nombres à virgule.
- La **caution** est distincte du prix et n'entre **jamais** dans le versement (voir plus bas).

## Déclencheur du versement

Le versement part quand le **démarrage de la location est confirmé** : l'état des lieux de départ est signé
dans l'application **par le propriétaire ou l'agence, et par le client**.

- Le client confirme dans l'application en un clic s'il est connecté ; sinon, par un **code SMS**.
- Le versement ne part **jamais** sur la seule déclaration du propriétaire ou de l'agence.

## Avant le départ

Annulation, refus du propriétaire ou véhicule non fourni : le client est **remboursé depuis les fonds
conservés**, selon la politique d'annulation. La plateforme n'avance jamais d'argent.

Politique d'annulation :

| Cas                                                                | Remboursement du locataire             |
| ------------------------------------------------------------------ | -------------------------------------- |
| Annulation par le locataire **jusqu'à 48 h avant le départ**       | Totalité (prix et caution)             |
| Annulation par le locataire **moins de 48 h avant le départ**      | Caution et 50 % du prix de la location |
| Annulation par le propriétaire ou l'agence, ou véhicule non fourni | Totalité (prix et caution)             |

Les 50 % retenus sur une annulation tardive sont **versés au bénéficiaire (propriétaire ou agence), moins
la commission habituelle de 10 %**, comme pour une location effectuée (décision du 30 novembre 2026).
Exemple : prix de la location 157 500 FCFA → 78 750 FCFA retenus → 7 875 FCFA de commission → 70 875 FCFA
versés au bénéficiaire. Comme les autres versements, il est idempotent et tracé dans le journal d'audit ;
les montants sont calculés et enregistrés à l’annulation (tâche 5.5), le versement part avec le module Paiements.

## Après le départ

Un problème pendant la location, ou un remboursement partiel décidé lors d'un litige, est **retenu sur les
versements suivants** du bénéficiaire (**solde négatif**), sans relance manuelle.

## Garanties techniques

- **Idempotence** : un seul versement par réservation, même si l'événement de départ est reçu plusieurs fois
  (clé d'idempotence par réservation, contrainte d'unicité en base).
- **Traçabilité** : chaque versement, retenue et remboursement est inscrit au journal d'audit.
- **File de traitement** : les versements passent par une file BullMQ (reprise automatique en cas d'échec
  de l'agrégateur, sans double paiement).

## Compte de versement

- Pour une agence, il est **réservé au titulaire** : ni le gérant ni le chauffeur ne peuvent le voir ou le
  modifier (403). Voir [`AGENCES.md`](AGENCES.md).
- Tout changement exige un **code SMS** du titulaire (ou du propriétaire particulier) et lui envoie une
  notification.
- Les versements et relevés ne sont consultables que par le titulaire.
- Le code est envoyé sur le **numéro vérifié** du titulaire, jamais sur le numéro saisi pour le compte.
- Après un changement, les versements attendent **24 h** (`PAYOUT_ACCOUNT_HOLD_HOURS`) : le titulaire a le
  temps de réagir à un changement qu'il n'a pas fait. Un tout premier compte sert tout de suite.
- Au lancement, seuls les comptes **Mobile Money** (MTN, Moov, Celtiis) sont acceptés : FeexPay ne crédite
  les comptes bancaires que depuis son tableau de bord.
- Sans compte, les versements attendent et le bénéficiaire est prévenu ; ils partent dès que le compte est
  enregistré.

## Caution

Distincte du prix et jamais incluse dans le versement. Décision validée le 30 novembre 2026 :

- elle est **payée avec la location** et **conservée par la plateforme** (jamais encaissée directement par
  l'agence ou le propriétaire) ;
- elle est **restituée au locataire après l'état des lieux de retour**, sauf retenue acceptée par les deux
  parties ou décidée lors d'un litige ;
- une retenue contestée reste bloquée jusqu'à la décision de l'opératrice.

## Frais

L'agrégateur prend des frais sur chaque paiement reçu et sur chaque virement envoyé. Qui les paie se règle
sans toucher au code, séparément pour les paiements et pour les versements :

| Réglage | Valeurs | Au lancement | Effet |
| --- | --- | --- | --- |
| `PAYMENT_FEES_PAID_BY` | `PLATFORM` ou `RENTER` | `PLATFORM` | `RENTER` : les frais Mobile Money s'ajoutent au montant à payer, sur une ligne à part affichée avant le paiement |
| `PAYOUT_FEES_PAID_BY` | `PLATFORM` ou `BENEFICIARY` | `PLATFORM` | `BENEFICIARY` : les frais du virement sont déduits du versement |

- **Carte : les frais sont toujours payés par le locataire.** FeexPay les ajoute lui-même sur sa page de
  paiement (3,5 % pour une carte de la zone UEMOA, 3,9 % ailleurs, selon la zone choisie) et la boutique reçoit
  le montant demandé. L'écran l'annonce avant la redirection. Le réglage ne s'applique donc qu'au Mobile
  Money ; à revoir si FeexPay permet à la boutique de prendre ces frais.
- Les frais d'un **remboursement** sont toujours payés par la plateforme : le locataire reçoit exactement ce
  que prévoit la politique d'annulation.
- Frais payés par le locataire (`RENTER`) : ils lui sont rendus quand l'annulation vient du propriétaire ou
  de l'agence, ou quand le paiement est en trop ; ils ne le sont pas quand il annule lui-même.
- Les frais sont calculés en points de base (1,5 % = 150) et **arrondis au franc supérieur**.
- La règle et les taux sont **figés sur chaque paiement et chaque versement** au moment de leur création,
  comme le prix sur la réservation : un changement de réglage ne s'applique qu'aux opérations suivantes.

## Agrégateur : FeexPay

Choisi le 2 décembre 2026 (au lieu de FedaPay ou KKiaPay). FeexPay encaisse et verse par **MTN, Moov et
Celtiis** au Bénin, et encaisse par carte. Il est caché derrière une interface (`PAYMENT_PROVIDER`) : un
**fournisseur de développement** simule paiements et virements en local et dans les tests, et un autre
agrégateur pourra être ajouté sans toucher aux règles.

| Besoin | Ce que permet FeexPay | Conséquence pour Dohoun |
| --- | --- | --- |
| Encaisser par Mobile Money | Demande de paiement par réseau ; le client confirme sur son téléphone ; 100 à 2 000 000 FCFA | Au-dessus du plafond, Mobile Money n'est pas proposé (carte seulement), à revoir si besoin |
| Encaisser par carte | Page de paiement FeexPay avec 3-D Secure, puis retour sur le site ; frais ajoutés au client | Activée après validation du dossier « carte » de la boutique (`PAYMENT_CARD_ENABLED`) ; frais à la charge du locataire |
| Connaître le résultat | Message signé (HMAC) envoyé au serveur (webhook) et route d'état | Signature vérifiée, puis le serveur **redemande toujours l'état** à FeexPay : le message seul ne suffit pas |
| Verser | Virement vers un numéro Mobile Money, d'abord « en attente », état à vérifier ensuite | La file redemande l'état quelques minutes après l'envoi |
| Rembourser | **Aucune opération de remboursement** | Un remboursement est un virement vers le locataire |
| Éviter les doublons | En-tête `Idempotency-Key` sur chaque paiement et chaque virement | Une clé enregistrée avec chaque tentative et chaque virement, réutilisée pour renvoyer la même demande |
| Trésorerie | **Solde tenu par canal** (MTN, Moov, Celtiis, carte) ; un virement puise dans le solde de son réseau, frais en plus | Un virement sans solde suffisant attend, avec une alerte ; l'argent payé par carte se rapatrie depuis le tableau de bord FeexPay |
| Sécurité des virements | Adresse IP du serveur autorisée obligatoire ; activation par le support FeexPay | À préparer pour la mise en ligne (phase 10) |
| Tests | Environnement de test complet : le résultat dépend des derniers chiffres du numéro ou de la carte | Tests automatiques de l'adaptateur sans argent réel |

Grille publiée par FeexPay (à confirmer pour le Bénin) : 1,5 % par paiement Mobile Money, 3,5 % par carte de
la zone UEMOA (3,9 % hors zone), 1,5 % par virement Mobile Money. Les détails techniques (routes, champs,
signature du webhook, numéros de test) sont dans [`FEEXPAY.md`](FEEXPAY.md).

## Journal des mouvements

Chaque entrée ou sortie d'argent est une ligne du journal des mouvements, en francs CFA entiers, rattachée à
la réservation et, pour les versements, au bénéficiaire : paiement reçu, caution conservée, remboursement,
versement, commission, frais de l'agrégateur, retenue sur solde négatif. Pour chaque réservation :

```text
payé = rendu + versé + part de la plateforme (commission et frais) + caution encore conservée
```

Le solde négatif d'un bénéficiaire est la somme de ses retenues non encore rattrapées.

## Réglages

Dans la configuration du serveur, vérifiés au démarrage comme les autres variables d'environnement :

| Réglage | Au lancement | Rôle |
| --- | --- | --- |
| `PAYMENT_PROVIDER` | `development` en local, `feexpay` en recette et en production | Agrégateur utilisé |
| `PAYMENT_CARD_ENABLED` | `false` | Paiement par carte proposé ou non |
| `PAYMENT_FEES_PAID_BY` | `PLATFORM` | Qui paie les frais d'un paiement |
| `PAYOUT_FEES_PAID_BY` | `PLATFORM` | Qui paie les frais d'un versement |
| `PAYMENT_FEE_MOBILE_MONEY_BPS`, `PAYOUT_FEE_BPS` | 150, 150 | Taux des frais Mobile Money, en points de base |
| `PAYMENT_MOBILE_MONEY_MAX_AMOUNT` | 2 000 000 | Plafond d'un paiement Mobile Money |
| `PAYMENT_GRACE_MINUTES` | 15 | Temps laissé à un paiement lancé avant le délai pour aboutir |
| `PAYOUT_MAX_AMOUNT` | 1 000 000 | Plafond d'un virement ; au-delà, découpé |
| `PAYOUT_MAX_ATTEMPTS` | 3 | Essais automatiques d'un virement échoué |
| `PAYOUT_ACCOUNT_HOLD_HOURS` | 24 | Attente des versements après un changement de compte |
| `BOOKING_COMMISSION_RATE_BPS` | 1000 | Commission (existe depuis la phase 5, figée sur chaque réservation) |

## Branchement avec la phase 7

- Le **versement au départ** part quand le locataire signe l'état des lieux de départ :
  `PayoutsService.departurePayout` est appelé dans la transaction qui passe la réservation en cours.
- La **restitution de la caution** part quand l'état des lieux de retour est accepté (par le locataire ou
  tacitement), contesté (part non contestée seulement) ou clos d'office : remboursement `DEPOSIT_RETURN`, et
  retenue acceptée versée au bénéficiaire sans commission (raison `DEPOSIT_RETENTION`). Voir
  [`ETATS_DES_LIEUX.md`](ETATS_DES_LIEUX.md).
- Une retenue contestée reste conservée jusqu'à la décision de l'équipe (litiges, phase 9).

## À vérifier

- Grille de FeexPay pour le Bénin (Celtiis notamment), plafond d'un virement et limites par numéro et par
  jour en production : non publiés dans la documentation (relue le 3 décembre 2026), à demander au support.
- Possibilité pour la boutique de prendre à sa charge les frais de carte.
- Activation des virements et du paiement par carte par FeexPay, adresse IP fixe du serveur (phase 10).
- Cadre réglementaire BCEAO / UEMOA pour la conservation des fonds de tiers (hors code, avant la mise en
  ligne).
