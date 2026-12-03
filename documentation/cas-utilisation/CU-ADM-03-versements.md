# CU-ADM-03 — Versements et paiements à traiter

Les virements partent seuls ; l'opératrice n'intervient que sur ceux qui bloquent : virement refusé définitivement ou essais épuisés, attente de solde chez l'agrégateur, paiement reçu avec un montant inattendu. Elle suit aussi les soldes négatifs. Les règles sont dans [`ADMINISTRATION.md`](../ADMINISTRATION.md) et [`PAIEMENTS.md`](../PAIEMENTS.md).

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-ADM-03 |
| Acteur principal | L'opératrice (rôle `ADMIN`) |
| Acteurs secondaires | Le bénéficiaire ou le locataire (prévenus) ; l'agrégateur FeexPay |
| Objectif | Débloquer l'argent qui attend, sans jamais le détourner |
| Déclencheur | « Versements » dans l'espace d'administration |
| Préconditions | Être connecté avec le rôle `ADMIN` |
| Résultat attendu | Virement relancé ou paiement remboursé, et inscrit au journal |
| Résultat minimal en cas d'échec | Le virement reste dans son état ; aucun envoi en double |

## Parcours

```mermaid
flowchart LR
    A[Versements] --> B[À corriger<br/>essais épuisés ou refus]
    A --> C[En attente de solde<br/>par réseau]
    A --> D[Paiements mis de côté]
    A --> E[Soldes négatifs]
    B -- "compte corrigé" --> F[Relancer]
    C -- "solde rechargé" --> F
    D --> G[Rembourser en totalité]
```

## Scénario principal

Exemple : le versement de Houénou Auto (`DOH-9QK1-Z2`) a échoué deux fois, le numéro Moov ayant été refusé ; la titulaire a depuis enregistré un nouveau compte MTN.

1. L'opératrice ouvre « Versements » : chiffres du jour (versés, en file, en échec, soldes négatifs), puis les virements qui demandent une action, les plus anciens en tête.
2. Chaque ligne donne la réservation, le bénéficiaire ou le locataire, le montant, le réseau et le numéro masqué, le motif du refus, le nombre d'essais et la date du prochain.
3. Elle voit que le compte de versement a changé depuis l'échec ; elle clique sur « Relancer maintenant ».
4. L'API remet le virement « à envoyer » avec des essais repartis de zéro, vers le compte actuel du bénéficiaire (le délai de sécurité de 24 h après un changement de compte s'applique toujours).
5. Le virement repart par la file habituelle ; la ligne quitte la liste quand il est reçu.

## Variantes

**A. Attente de solde** : les virements en attente de solde sont groupés par réseau (MTN, Moov, Celtiis) avec le total nécessaire ; après avoir rechargé le solde chez FeexPay, l'opératrice relance le groupe.

**B. Paiement mis de côté** : un paiement dont le montant ou la devise reçus diffèrent de l'attendu apparaît avec les deux montants ; l'opératrice le rembourse en totalité, et le locataire est prévenu. La réservation reste non confirmée.

**C. Soldes négatifs** : liste des propriétaires et agences qui doivent une somme (décidée lors d'un litige), avec ce qui a déjà été retenu sur leurs versements. Lecture seule.

## Cas d'erreur et exceptions

| Étape | Situation | Réponse du système |
| --- | --- | --- |
| 1 | Compte sans rôle `ADMIN` | API 403 |
| 3 | Virement déjà reçu, en cours d'envoi, ou dont l'envoi a pu aboutir sans réponse de l'agrégateur | API 409 : pas de relance, pour ne jamais payer deux fois |
| 3 | Bénéficiaire toujours sans compte valide | API 409 : « Le bénéficiaire doit d'abord corriger son compte » |
| B | Paiement déjà remboursé | API 409 |

## Règles métier et sécurité

- L'opératrice ne choisit ni le montant ni la destination d'un virement : elle ne fait que relancer ce que le serveur a calculé.
- Le numéro du compte de destination reste masqué à l'écran.

**Journal d'audit** : relance (virement, opératrice), remboursement d'un paiement mis de côté.

## Critères d'acceptation

Vérifiés à la clôture de la phase 9 (tâche 9.8). API : `backend/test/admin-operations.e2e-spec.ts` et `backend/test/disputes-model.e2e-spec.ts` ; écrans : `frontend/src/app/compte/administration/argent/admin-money-reviews.test.tsx` ; parcours : `e2e/tests/disputes.spec.ts`.

- [x] Seul un compte `ADMIN` voit les virements à traiter (à corriger, en attente de solde), les paiements mis de côté et les soldes négatifs.
- [x] Relancer remet un virement à envoyer, essais à zéro, vers le compte actuel ; un virement déjà reçu, en cours ou peut-être envoyé est refusé (409).
- [x] Un paiement dont le montant ou la devise reçus diffèrent de l'attendu est mis de côté sans confirmer la réservation ; l'opératrice le rembourse en totalité, une seule fois.
- [x] Chaque relance et chaque remboursement est journalisé.
