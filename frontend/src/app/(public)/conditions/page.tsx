import type { Metadata } from 'next';
import Link from 'next/link';
import { type LegalSection, LegalPage } from '@/components/site/legal-page';

export const metadata: Metadata = { title: 'Conditions d’utilisation' };

const sections: LegalSection[] = [
  {
    id: 'objet',
    title: 'Objet du service',
    content: (
      <p>
        Dohoun met en relation des propriétaires de véhicules, particuliers ou agences, et des
        locataires au Bénin. Dohoun n’est pas loueur : le contrat de location est conclu entre le
        propriétaire et le locataire, et signé par les deux dans l’application.
      </p>
    ),
  },
  {
    id: 'beta',
    title: 'Bêta',
    content: (
      <p>
        Pendant la bêta, Dohoun est ouvert à Cotonou sur invitation. Le service peut évoluer ou être
        interrompu ; les réservations payées sont menées à leur terme ou remboursées.
      </p>
    ),
  },
  {
    id: 'comptes',
    title: 'Comptes et vérifications',
    content: (
      <>
        <p>
          Un seul compte par personne. L’adresse e-mail est confirmée à l’inscription ; le numéro de
          mobile, l’identité et, pour conduire, le permis sont vérifiés avant de louer ou de mettre
          un véhicule en location.
        </p>
        <p>
          Les véhicules ne sont publiés qu’après contrôle de la carte grise, de l’assurance et de la
          visite technique. Une annonce est suspendue automatiquement quand un document expire.
        </p>
      </>
    ),
  },
  {
    id: 'reservation',
    title: 'Réservation et paiement',
    content: (
      <>
        <p>
          Le propriétaire répond à une demande sous 24 h. Après son accord, le locataire paie sous
          12 h la totalité du prix et la caution, par Mobile Money (et par carte lorsqu’elle est
          proposée). Sans réponse ou sans paiement dans ces délais, la demande expire.
        </p>
        <p>
          Dohoun conserve le paiement jusqu’au départ de la location, puis verse au propriétaire le
          prix diminué de la commission (10 %). Le locataire ne paie aucun frais de service.
        </p>
      </>
    ),
  },
  {
    id: 'annulation',
    title: 'Annulation',
    content: (
      <>
        <p>
          Le locataire peut annuler gratuitement jusqu’à 48 h avant le départ. Ensuite, 50 % du prix
          de la location est retenu ; la caution est toujours rendue.
        </p>
        <p>
          Si le propriétaire annule ou ne fournit pas le véhicule, le locataire est remboursé
          intégralement.
        </p>
      </>
    ),
  },
  {
    id: 'etat-des-lieux',
    title: 'États des lieux et caution',
    content: (
      <p>
        Un état des lieux photographié et horodaté est signé par les deux parties au départ et au
        retour. Seuls les dégâts absents de l’état des lieux de départ peuvent être retenus sur la
        caution.
      </p>
    ),
  },
  {
    id: 'litiges',
    title: 'Litiges',
    content: (
      <p>
        En cas de désaccord, chaque partie peut ouvrir un litige depuis la réservation. Dohoun
        décide à partir des états des lieux, du contrat et des échanges ; le montant contesté reste
        bloqué jusqu’à la décision.
      </p>
    ),
  },
  {
    id: 'avis',
    title: 'Avis',
    content: (
      <p>
        Seules les personnes ayant réellement effectué une location peuvent laisser un avis. Les
        deux avis sont publiés en même temps, ou 14 jours après la fin de la location. Un avis
        abusif peut être signalé et masqué par Dohoun.
      </p>
    ),
  },
  {
    id: 'compte',
    title: 'Suspension et suppression du compte',
    content: (
      <p>
        Dohoun peut suspendre un compte qui ne respecte pas ces conditions, en indiquant le motif.
        Chacun peut supprimer son compte depuis{' '}
        <Link href="/compte/profil/donnees">Mes données</Link>, une fois ses locations, litiges et
        versements terminés.
      </p>
    ),
  },
  {
    id: 'donnees',
    title: 'Données personnelles',
    content: (
      <p>
        Les pièces d’identité et documents servent uniquement aux vérifications et ne sont jamais
        montrés aux autres utilisateurs. Le détail est dans la{' '}
        <Link href="/confidentialite">politique de confidentialité</Link>.
      </p>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Conditions d’utilisation"
      version="Version du 4 décembre 2026"
      sections={sections}
    />
  );
}
