# ROADMAP

Chaque phase est découpée en modules : Design → Frontend → Backend → DevOps → Intégration → Git.
Une phase n'est terminée que lorsque tous ses critères de validation sont remplis.

| Phase | Nom | Contenu principal | Statut |
|-------|-----|-------------------|--------|
| 0 | Initialisation | Environnement, dépôt, Docker, squelettes frontend/backend, design system, CI | 🟢 Terminée (v0.0.1) |
| 1 | Comptes & authentification | Inscription par e-mail, connexion, codes e-mail/SMS, rôles, profils, agences | 🟢 Terminée sur develop (v0.1.0 à publier) |
| 2 | Vérification (KYC) | Pièce d'identité, selfie, permis de conduire, validation par l'admin | 🟢 Terminée sur develop (v0.2.0 à publier) |
| 3 | Véhicules | Annonces, photos, caractéristiques, tarifs, documents du véhicule, option chauffeur | 🟢 Terminée sur develop (v0.3.0 à publier) |
| 4 | Disponibilités & recherche | Calendrier, recherche par ville / catégorie / budget / dates, filtres | 🟢 Terminée sur develop (v0.4.0 à publier) |
| 5 | Réservations | Demande, validation du propriétaire, annulation, expiration | 🟢 Terminée sur develop (v0.5.0 à publier) |
| 6 | Paiements | Mobile Money et carte, caution, commissions, versements aux propriétaires | 🟢 Terminée sur develop (v0.6.0 à publier) |
| 7 | Contrats & états des lieux | Contrat numérique, état des lieux photo avant/après | 🟢 Terminée sur develop (v0.7.0 à publier) |
| 8 | Avis & notifications | Avis croisés, notifications email / SMS / in-app | 🟢 Terminée sur develop (v0.8.0 à publier) |
| 9 | Administration & litiges | Tableau de bord admin, modération, gestion des incidents et litiges | 🟢 Terminée sur develop (v0.9.0 à publier) |
| 10 | Pré-production | Audit sécurité, performances, déploiement, version bêta | 🟡 En cours |

Légende : ⚪ À venir · 🟡 En cours · 🟢 Terminée

## Après le MVP

- **Réglages modifiables depuis l'administration** (décision du 3 décembre 2026) : commission, délais et
  plafonds restent des variables d'environnement au lancement, affichées en lecture seule ; les changer depuis
  l'écran demandera un historique des valeurs et leur prise d'effet sur les seules nouvelles réservations.
- **Rôles d'administration distincts** (décision du 3 décembre 2026) : un seul rôle `ADMIN` au lancement ;
  séparer plus tard la modération, les litiges et l'argent.
- **Réponse publique à un avis** (décision du 3 décembre 2026) : la personne notée pourrait répondre une fois,
  sous l'avis. Écartée du MVP : la publication à l'aveugle et le signalement couvrent l'essentiel.
- **Courses à l’heure ou à la demi-journée** (idée du 30 novembre 2026) : offre à part, probablement avec
  chauffeur d’abord. À décider : prix à l’heure ou forfaits, durée minimale, réservation immédiate, délais de
  réponse et d’annulation, état des lieux simplifié. Impact technique : réservations et indisponibilités en
  heures (`timestamptz`) au lieu de jours, par une migration ; permettra aussi une heure de remise (départ le
  jour même).
