import type { Metadata } from 'next';
import { FormAlert } from '@/components/ui/form-alert';
import { PublicFrame } from '../_components/frames';

export const metadata: Metadata = { title: 'Conditions d’utilisation' };

const sections = [
  {
    id: 'objet',
    title: 'Objet du service',
    text: [
      'Dohoun met en relation des propriétaires de véhicules, particuliers ou agences, et des locataires au Bénin. Dohoun n’est pas loueur : le contrat de location est conclu entre le propriétaire et le locataire.',
    ],
  },
  {
    id: 'comptes',
    title: 'Comptes et vérifications',
    text: [
      'Un seul compte par personne. L’adresse e-mail est confirmée à l’inscription ; le numéro de mobile, l’identité et, pour conduire, le permis sont vérifiés avant de louer ou de mettre un véhicule en location.',
      'Les véhicules ne sont publiés qu’après contrôle de la carte grise, de l’assurance et de la visite technique. Une annonce est suspendue automatiquement quand un document expire.',
    ],
  },
  {
    id: 'reservation',
    title: 'Réservation et paiement',
    text: [
      'Le propriétaire répond à une demande sous 24 h. Après son accord, le locataire paie sous 12 h la totalité du prix et la caution, par Mobile Money ou par carte.',
      'Dohoun conserve le paiement jusqu’au départ de la location, puis verse au propriétaire le prix diminué de la commission (10 %). Le locataire ne paie aucun frais de service.',
    ],
  },
  {
    id: 'annulation',
    title: 'Annulation',
    text: [
      'Le locataire peut annuler gratuitement jusqu’à 48 h avant le départ. Ensuite, 50 % du prix de la location est retenu ; la caution est toujours rendue.',
      'Si le propriétaire annule ou ne fournit pas le véhicule, le locataire est remboursé intégralement.',
    ],
  },
  {
    id: 'etat-des-lieux',
    title: 'États des lieux et caution',
    text: [
      'Un état des lieux photographié et horodaté est signé par les deux parties au départ et au retour. Seuls les dégâts absents de l’état des lieux de départ peuvent être retenus sur la caution.',
    ],
  },
  {
    id: 'litiges',
    title: 'Litiges',
    text: [
      'En cas de désaccord, chaque partie peut ouvrir un litige depuis la réservation. Dohoun décide à partir des états des lieux, du contrat et des échanges ; le montant contesté reste bloqué jusqu’à la décision.',
    ],
  },
  {
    id: 'avis',
    title: 'Avis',
    text: [
      'Seules les personnes ayant réellement effectué une location peuvent laisser un avis. Les deux avis sont publiés en même temps, ou 14 jours après la fin de la location.',
    ],
  },
  {
    id: 'donnees',
    title: 'Données personnelles',
    text: [
      'Les pièces d’identité et documents sont utilisés uniquement pour les vérifications et ne sont jamais montrés aux autres utilisateurs. Le numéro de téléphone n’est partagé qu’entre les parties d’une réservation confirmée.',
    ],
  },
];

export default function TermsMockup() {
  return (
    <PublicFrame wide>
      <div className="flex flex-col gap-2">
        <h1 className="text-h1">Conditions d’utilisation</h1>
        <p className="text-small text-secondary">Version du 30 novembre 2026</p>
      </div>
      <FormAlert tone="info">
        Texte de travail tiré des règles validées : à faire relire par un juriste avant la mise en
        ligne.
      </FormAlert>
      <div className="grid gap-8 lg:grid-cols-[14rem_1fr]">
        <nav aria-label="Sommaire" className="lg:sticky lg:top-6 lg:self-start">
          <ol className="flex flex-col gap-1 rounded-lg border border-default bg-surface p-4 text-small">
            {sections.map(({ id, title }, index) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="block rounded-sm px-2 py-1.5 text-secondary hover:bg-subtle hover:text-primary"
                >
                  {index + 1}. {title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="flex max-w-2xl flex-col gap-8">
          {sections.map(({ id, title, text }, index) => (
            <section key={id} id={id} className="flex scroll-mt-6 flex-col gap-3">
              <h2 className="text-h2">
                {index + 1}. {title}
              </h2>
              {text.map((paragraph) => (
                <p key={paragraph} className="text-body text-secondary">
                  {paragraph}
                </p>
              ))}
            </section>
          ))}
        </div>
      </div>
    </PublicFrame>
  );
}
