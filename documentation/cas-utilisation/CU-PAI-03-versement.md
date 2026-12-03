# CU-PAI-03 — Versement au propriétaire ou à l'agence

Le bénéficiaire d'une réservation (propriétaire particulier ou agence) reçoit automatiquement son argent, commission déduite, sur son compte de versement ([CU-PAI-04](CU-PAI-04-compte-versement.md)). Les règles sont dans [`PAIEMENTS.md`](../PAIEMENTS.md).

## Fiche du cas

| Élément | Description |
| --- | --- |
| Identifiant | CU-PAI-03 |
| Acteur principal | Le système (file des virements) |
| Acteurs secondaires | Le propriétaire particulier, ou le titulaire de l'agence ; l'agrégateur de paiement (FeexPay) |
| Objectif | Verser une seule fois le montant net dû, sans action manuelle |
| Déclencheur | Départ confirmé par l'état des lieux signé des deux côtés ([CU-EDL-01](CU-EDL-01-etat-des-lieux-depart.md), phase 7) ; annulation tardive par le locataire, pour la part retenue (dès la phase 6) ; retenue sur la caution acceptée ([CU-EDL-02](CU-EDL-02-etat-des-lieux-retour.md), sans commission) |
| Préconditions | Paiement réussi de la réservation ; montant net calculé |
| Résultat attendu | Virement réussi vers le compte de versement, inscrit au journal des mouvements, bénéficiaire prévenu |
| Résultat minimal en cas d'échec | Le montant reste dû et visible dans « Mes versements » ; nouvel essai automatique ; jamais deux versements pour la même réservation et la même raison |

## Calcul du montant versé

```text
commission = prix de la location × taux figé sur la réservation (10 % au lancement)
net        = prix de la location − commission − frais du virement (si le réglage les met à la charge du bénéficiaire)
versé      = net − solde négatif à rattraper (sans descendre sous zéro)
```

| Exemple : prix 157 500 FCFA | Frais du virement payés par la plateforme (`PAYOUT_FEES_PAID_BY=PLATFORM`, au lancement) | Frais payés par le bénéficiaire (`BENEFICIARY`, 1,5 %) |
| --- | --- | --- |
| Commission (10 %) | 15 750 FCFA | 15 750 FCFA |
| Frais du virement | 0 | 2 127 FCFA (arrondis au franc supérieur) |
| Versé | **141 750 FCFA** | **139 623 FCFA** |

La caution n'entre jamais dans le versement. La règle de frais et les taux sont figés sur chaque versement au moment où il est créé.

## Scénario principal : départ confirmé

Exemple : la location du RAV4 de « Cotonou Auto Location » démarre le 12 décembre.

1. L'état des lieux de départ est signé par l'agence et par Rodrigue (phase 7). Le module des états des lieux signale le départ confirmé au module Paiements.
2. Dans la même opération, le système crée le versement « À envoyer » de 141 750 FCFA (un seul par réservation et par raison, garanti par la base) et le place dans la file.
3. La file envoie le virement à l'agrégateur, vers le compte de versement de l'agence (MTN Mobile Money au nom de l'agence). Le versement passe à « Envoyé ».
4. Quelques minutes plus tard, la file redemande l'état à l'agrégateur, qui le confirme réussi.
5. Le versement passe à « Versé » ; le journal inscrit la sortie vers l'agence et la commission de la plateforme.
6. Le titulaire reçoit une notification et un e-mail « Versement envoyé : 141 750 FCFA ». Le versement apparaît dans « Mes versements », visible par le titulaire seulement.

## Variantes

**A. Annulation tardive par le locataire** : la part retenue (78 750 FCFA), moins 10 % de commission, soit 70 875 FCFA, est versée **dès l'annulation**, selon les mêmes étapes.

**B. Solde négatif** : une somme due par le bénéficiaire (remboursement partiel décidé lors d'un litige, phase 9) est retenue sur ses versements suivants. Si un versement ne suffit pas, il est réduit à zéro et le reste de la dette passe au suivant. Le détail de la retenue est affiché sur le versement.

**C. Pas encore de compte de versement** : le versement attend (« En attente de votre compte de versement ») ; le bénéficiaire est prévenu et le versement part dès que le compte est enregistré.

**D. Compte de versement modifié récemment** : par sécurité, les versements attendent 24 h après un changement de compte (réglage `PAYOUT_ACCOUNT_HOLD_HOURS`), puis partent vers le nouveau compte.

## Cas d'erreur et exceptions

| Situation | Réponse du système |
| --- | --- |
| Départ confirmé reçu deux fois, ou annulation rejouée | Un seul versement (contrainte d'unicité par réservation et raison) |
| Agrégateur indisponible, ou virement « Échoué » pour une raison passagère | Nouvel essai automatique, de plus en plus espacé (3 essais au plus, réglables), sans second virement |
| Solde du réseau insuffisant chez l'agrégateur (le solde est tenu par réseau : MTN, Moov, Celtiis) | Versement mis en attente avec une alerte pour l'opératrice ; il repart quand le solde le permet, sans compter comme un essai |
| Refus définitif (numéro inexistant, compte bloqué, nom différent) | Versement « À corriger » ; le bénéficiaire est prévenu de mettre à jour son compte ; le versement repart avec le nouveau compte ; l'opératrice le voit (écran en phase 9) |
| État « Envoyé » sans réponse | La file redemande l'état jusqu'à un résultat ; jamais renvoyé tant qu'il n'est pas « Échoué » |
| Montant au-dessus du plafond d'un virement (`PAYOUT_MAX_AMOUNT`) | Découpé en plusieurs virements, suivis ensemble |
| Trop de virements vers un même numéro dans la journée (limite de l'opérateur) | Virement suivant décalé, sans être perdu |
| Un gérant ou un chauffeur demande les versements de l'agence | API 403 |

## Règles métier et sécurité

- Le versement ne part **jamais** sur la seule déclaration du propriétaire ou de l'agence : seul le départ confirmé des deux côtés, ou une annulation enregistrée, le déclenche.
- Le montant est calculé par le serveur à partir du prix et du taux figés sur la réservation.
- La plateforme n'avance jamais d'argent : un versement ne dépasse jamais ce qui a été payé pour la réservation, moins ce qui a été rendu au locataire.
- Pour une agence, l'argent va au compte de versement de l'agence, géré par le titulaire seul.
- Prévenir le bénéficiaire : dans l'application et par e-mail, jamais par SMS.

**Journal d'audit** : création, retenue appliquée, envoi, essais, résultat de chaque versement.

## Critères d'acceptation

Vérifiés à la clôture de la phase 6 (tâche 6.8), le versement au départ étant appelé directement (son déclencheur, l'état des lieux de départ, arrive en phase 7). API : `backend/test/payouts.e2e-spec.ts` et `payments-refunds.e2e-spec.ts` (file des virements) ; écrans : `frontend/src/app/compte/versements/payouts-page.test.tsx` ; parcours : `e2e/tests/payment.spec.ts`.

- [x] Pour un prix de 157 500 FCFA, le versement est de 141 750 FCFA avec les frais à la charge de la plateforme, et de 139 623 FCFA avec les frais à la charge du bénéficiaire.
- [x] Une annulation tardive crée un versement de 70 875 FCFA, dès l'annulation.
- [x] Un déclencheur reçu deux fois ne crée qu'un versement.
- [x] Un solde négatif est retenu sur les versements suivants, sans jamais produire un versement négatif.
- [x] Sans compte de versement, ou moins de 24 h après un changement de compte, le versement attend puis part de lui-même.
- [x] Un virement échoué est relancé sans doublon ; un refus définitif le met « À corriger » et prévient le bénéficiaire.
- [x] Les versements d'une agence ne sont visibles que par son titulaire ; un gérant ou un chauffeur reçoit 403.
- [x] Le journal des mouvements de chaque réservation s'équilibre : payé = rendu + versé + part de la plateforme (commission et frais) + caution encore conservée.
