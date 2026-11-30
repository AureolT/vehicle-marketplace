import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/brand/logo';
import { Badge } from './_components/ui';

export const metadata: Metadata = { title: 'Toutes les maquettes' };

type Screen = { href: string; title: string; phase: string };

const groups: { title: string; description: string; screens: Screen[] }[] = [
  {
    title: 'Trouver un véhicule',
    description: 'Visiteur ou locataire, sur mobile d’abord.',
    screens: [
      { href: '/maquettes/accueil', title: 'Accueil et recherche', phase: '4' },
      { href: '/maquettes/recherche', title: 'Résultats et filtres', phase: '4' },
      { href: '/maquettes/vehicule', title: 'Fiche véhicule', phase: '4' },
      {
        href: '/maquettes/proprietaire-public',
        title: 'Profil public du propriétaire',
        phase: '8',
      },
    ],
  },
  {
    title: 'Réserver et payer',
    description:
      'Demande, accord du propriétaire, paiement, confirmation, et les cas qui coincent.',
    screens: [
      { href: '/maquettes/reservation', title: 'Demande de réservation', phase: '5' },
      { href: '/maquettes/reservation/envoyee', title: 'Demande envoyée', phase: '5' },
      { href: '/maquettes/reservation/refusee', title: 'Demande refusée', phase: '5' },
      { href: '/maquettes/paiement', title: 'Paiement Mobile Money ou carte', phase: '6' },
      { href: '/maquettes/paiement/attente', title: 'Confirmation sur le téléphone', phase: '6' },
      { href: '/maquettes/paiement/echec', title: 'Paiement non abouti', phase: '6' },
      { href: '/maquettes/paiement/confirme', title: 'Réservation confirmée', phase: '6' },
    ],
  },
  {
    title: 'Espace locataire',
    description: 'Suivi de la location, du contrat à l’avis.',
    screens: [
      { href: '/maquettes/locations', title: 'Mes réservations', phase: '5' },
      { href: '/maquettes/locations/detail', title: 'Détail d’une réservation', phase: '5' },
      { href: '/maquettes/locations/annulation', title: 'Annuler une réservation', phase: '5' },
      { href: '/maquettes/contrat', title: 'Contrat de location', phase: '7' },
      { href: '/maquettes/etat-des-lieux', title: 'État des lieux de départ', phase: '7' },
      { href: '/maquettes/etat-des-lieux/retour', title: 'État des lieux de retour', phase: '7' },
      { href: '/maquettes/avis', title: 'Laisser un avis', phase: '8' },
      { href: '/maquettes/litige/nouveau', title: 'Signaler un problème', phase: '9' },
      { href: '/maquettes/litige', title: 'Suivi d’un litige', phase: '9' },
    ],
  },
  {
    title: 'Espace propriétaire et agence',
    description: 'Propriétaire particulier, puis agence vue par sa titulaire.',
    screens: [
      { href: '/maquettes/proprietaire', title: 'Tableau de bord du particulier', phase: '5' },
      {
        href: '/maquettes/espace/tableau-de-bord',
        title: 'Tableau de bord de l’agence',
        phase: '5',
      },
      { href: '/maquettes/espace/demandes', title: 'Demandes reçues', phase: '5' },
      { href: '/maquettes/espace/demande', title: 'Accepter ou refuser une demande', phase: '5' },
      { href: '/maquettes/espace/etat-des-lieux', title: 'Saisie de l’état des lieux', phase: '7' },
      { href: '/maquettes/espace/retour', title: 'Saisie du retour et retenue', phase: '7' },
      { href: '/maquettes/espace/versements', title: 'Versements (titulaire)', phase: '6' },
      { href: '/maquettes/espace/equipe', title: 'Équipe et invitations', phase: '5' },
      { href: '/maquettes/espace/chauffeur', title: 'Missions du chauffeur', phase: '5' },
    ],
  },
  {
    title: 'Administration',
    description: 'Opératrices Dohoun.',
    screens: [
      { href: '/maquettes/admin', title: 'Tableau de bord', phase: '9' },
      { href: '/maquettes/admin/litiges', title: 'Traitement d’un litige', phase: '9' },
      { href: '/maquettes/admin/avis', title: 'Avis signalés', phase: '9' },
      { href: '/maquettes/admin/versements', title: 'Versements en échec', phase: '9' },
      { href: '/maquettes/admin/reglages', title: 'Réglages', phase: '9' },
      { href: '/maquettes/admin/audit', title: 'Journal d’audit', phase: '9' },
    ],
  },
  {
    title: 'Pages communes',
    description: 'États vides, erreurs et pages d’information.',
    screens: [
      { href: '/maquettes/etats', title: 'États vides et erreurs', phase: '4' },
      { href: '/maquettes/aide', title: 'Aide', phase: '10' },
      { href: '/maquettes/conditions', title: 'Conditions d’utilisation', phase: '10' },
    ],
  },
];

const existing: { href: string; title: string }[] = [
  { href: '/', title: 'Page d’accueil actuelle' },
  { href: '/inscription', title: 'Inscription' },
  { href: '/connexion', title: 'Connexion' },
  { href: '/mot-de-passe-oublie', title: 'Mot de passe oublié' },
  { href: '/compte', title: 'Mon compte' },
  { href: '/compte/bienvenue', title: 'Bienvenue (choix du profil)' },
  { href: '/compte/profil', title: 'Profil' },
  { href: '/compte/verification', title: 'Vérification d’identité' },
  { href: '/compte/notifications', title: 'Notifications' },
  { href: '/compte/agences/nouvelle', title: 'Créer une agence' },
  { href: '/compte/agences', title: 'Mes agences' },
  { href: '/compte/vehicules', title: 'Mes véhicules' },
  { href: '/compte/vehicules/nouveau', title: 'Ajouter un véhicule' },
  { href: '/compte/administration/verifications', title: 'Vérifications (admin)' },
  { href: '/design-system', title: 'Design system' },
];

const rules = [
  'Le locataire paie après l’accord du propriétaire, dans les 12 h.',
  'La caution est payée avec la location, conservée par Dohoun et restituée après l’état des lieux de retour.',
  'Annulation gratuite jusqu’à 48 h avant le départ, puis 50 % du prix de la location retenu.',
  'Commission de 10 % au lancement ; aucun frais côté locataire.',
  'Le propriétaire a 24 h pour répondre à une demande.',
  'Avis publiés en même temps des deux côtés, ou 14 jours après la fin de la location.',
];

export default function MockupsIndex() {
  const count = groups.reduce((total, group) => total + group.screens.length, 0);
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-10 px-5 py-10 sm:px-8">
      <header className="flex flex-col gap-2">
        <Logo className="text-display" />
        <h1 className="text-h1">Maquettes des écrans</h1>
        <p className="text-body text-secondary">
          {count} écrans à venir, construits avec les jetons et composants du design system et des
          données fictives. Ils ne sont pas reliés à l’API et deviendront les vraies pages phase par
          phase.
        </p>
      </header>

      {groups.map(({ title, description, screens }) => (
        <section key={title} className="flex flex-col gap-3">
          <div>
            <h2 className="text-h2">{title}</h2>
            <p className="text-small text-secondary">{description}</p>
          </div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {screens.map(({ href, title: screen, phase }) => (
              <li key={href}>
                <Link
                  href={href}
                  className="flex items-center justify-between gap-3 rounded-md border border-default bg-surface px-4 py-3 hover:border-brand focus-visible:outline-2 focus-visible:outline-focus"
                >
                  <span className="text-body font-medium">{screen}</span>
                  <Badge>Phase {phase}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-h2">Pages déjà en place</h2>
          <p className="text-small text-secondary">
            Pages réelles, reliées à l’API (connexion requise pour l’espace compte).
          </p>
        </div>
        <ul className="grid gap-2 sm:grid-cols-3">
          {existing.map(({ href, title }) => (
            <li key={href}>
              <Link href={href} className="text-small text-brand hover:underline">
                {title}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3 rounded-lg bg-brand-subtle p-5">
        <h2 className="text-h3">Règles métier validées</h2>
        <p className="text-small text-secondary">
          Validées le 30 novembre 2026, détaillées dans documentation/RESERVATIONS.md et
          PAIEMENTS.md.
        </p>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-small">
          {rules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </section>
    </main>
  );
}
