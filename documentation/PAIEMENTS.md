# Paiements et versements

Règles métier validées, à appliquer en phase Paiements. **Rien n'est encore codé** : ce document fixe les
règles avant le choix de l'agrégateur (FedaPay ou KKiaPay) et le développement des modules `payments` et
`payouts`.

## Principe : 100 % au départ de la location

1. Le client paie **la totalité** sur la plateforme au moment de la réservation (Mobile Money MTN, Moov,
   Celtiis ou carte).
2. Les fonds sont conservés par la plateforme **jusqu'au départ de la location uniquement**.
3. Au départ confirmé, le bénéficiaire (agence ou propriétaire particulier) reçoit **100 % du montant net**,
   automatiquement.

```mermaid
flowchart LR
    A[Réservation<br/>paiement total] --> B[Fonds conservés]
    B --> C{Départ confirmé ?}
    C -- "état des lieux signé<br/>par les deux parties" --> D[Versement 100 % du net<br/>commission prélevée]
    C -- "annulation, refus,<br/>véhicule non fourni" --> E[Remboursement du client<br/>selon la politique d'annulation]
    D --> F{Problème après le départ ?}
    F -- oui --> G[Montant retenu sur les<br/>versements suivants]
```

## Calcul du montant versé

```text
net = prix de la location − commission de la plateforme
prix de la location = durée × tarif − réductions + option chauffeur
```

- La **commission** est un taux configurable (à définir), éventuellement différent pour les agences et les
  particuliers. Elle est prélevée **au moment du versement**.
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

## Caution

Distincte du prix et jamais incluse dans le versement. Le mode de gestion reste **à décider avec le
porteur du projet avant la phase Paiements** :

- bloquée par la plateforme, puis libérée après l'état des lieux de retour ;
- ou encaissée directement par l'agence.

## À vérifier en phase Paiements

- Capacité de versement automatique (payout) de FedaPay et de KKiaPay vers Mobile Money et comptes bancaires.
- Cadre réglementaire BCEAO / UEMOA pour la conservation des fonds de tiers.
