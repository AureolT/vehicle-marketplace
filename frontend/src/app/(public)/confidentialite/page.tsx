import type { Metadata } from 'next';
import Link from 'next/link';
import { type LegalSection, LegalPage } from '@/components/site/legal-page';

export const metadata: Metadata = { title: 'Politique de confidentialité' };

const retention: [string, string][] = [
  ['Compte et vérifications', 'Tant que le compte existe ; effacés 30 jours après sa suppression'],
  ['Pièces d’identité et permis refusés', '30 jours après le refus'],
  ['Copie de vos données', '7 jours après sa préparation'],
  ['Photos des états des lieux', '1 an après la fin de la location ou du litige'],
  ['Messages et pièces d’un litige', '1 an après la décision'],
  ['Journal de sécurité (adresse IP, navigateur)', '1 an'],
  ['Réservations, paiements, virements et contrats', '10 ans (obligations comptables), anonymisés'],
];

const sections: LegalSection[] = [
  {
    id: 'responsable',
    title: 'Qui traite vos données',
    content: (
      <p>
        Dohoun, dont les coordonnées figurent dans les{' '}
        <Link href="/mentions-legales">mentions légales</Link>. Le traitement relève du Code du
        numérique du Bénin (loi n° 2017-20) et de l’Autorité de Protection des Données à caractère
        Personnel (APDP).
      </p>
    ),
  },
  {
    id: 'donnees',
    title: 'Données collectées',
    content: (
      <ul>
        <li>Compte : nom, e-mail, numéro de mobile, mot de passe (jamais conservé en clair).</li>
        <li>
          Vérifications : pièce d’identité, selfie, permis de conduire ; documents des agences.
        </li>
        <li>Véhicules : photos, carte grise, assurance, visite technique.</li>
        <li>
          Locations : demandes, contrats, états des lieux et leurs photos, avis, litiges et
          messages.
        </li>
        <li>
          Paiements : numéro Mobile Money et montants. Les numéros de carte sont saisis chez le
          prestataire de paiement et ne passent pas par Dohoun.
        </li>
        <li>Sécurité : adresse IP et navigateur lors des connexions et des actions sensibles.</li>
      </ul>
    ),
  },
  {
    id: 'finalites',
    title: 'Pourquoi',
    content: (
      <ul>
        <li>Fournir le service : réservations, paiements, contrats, états des lieux, avis.</li>
        <li>Vérifier les personnes et les véhicules, et prévenir la fraude.</li>
        <li>Respecter les obligations comptables et répondre aux litiges.</li>
        <li>
          Vous prévenir par e-mail et notification ; les rappels et les avis peuvent être coupés.
        </li>
      </ul>
    ),
  },
  {
    id: 'partage',
    title: 'Qui y a accès',
    content: (
      <>
        <p>
          Les autres utilisateurs voient votre prénom et l’initiale de votre nom. Le téléphone et la
          plaque ne sont donnés aux deux parties qu’après le paiement d’une réservation. Les pièces
          d’identité ne sont vues que par les opératrices de Dohoun.
        </p>
        <p>Prestataires qui traitent des données pour Dohoun :</p>
        <ul>
          <li>hébergement du site et des fichiers, en France ;</li>
          <li>un second hébergeur, pour des copies de sauvegarde chiffrées ;</li>
          <li>
            Sentry, pour le suivi des erreurs techniques, sans donnée personnelle (Union européenne)
            ;
          </li>
          <li>Brevo, pour l’envoi des e-mails (Union européenne) ;</li>
          <li>BulkGate, pour l’envoi des SMS ;</li>
          <li>FeexPay, pour les paiements et les versements ;</li>
          <li>Google, seulement si vous choisissez « Continuer avec Google ».</li>
        </ul>
        <p>Aucune donnée n’est vendue ni utilisée pour de la publicité.</p>
      </>
    ),
  },
  {
    id: 'conservation',
    title: 'Combien de temps',
    content: (
      <dl className="grid gap-x-6 gap-y-2 text-small sm:grid-cols-[1fr_1fr]">
        {retention.map(([what, how]) => (
          <div key={what} className="contents">
            <dt className="font-medium text-primary">{what}</dt>
            <dd>{how}</dd>
          </div>
        ))}
      </dl>
    ),
  },
  {
    id: 'droits',
    title: 'Vos droits',
    content: (
      <>
        <p>
          Depuis <Link href="/compte/profil/donnees">Mes données</Link>, vous obtenez une copie de
          vos données et vous supprimez votre compte. Vous corrigez vos informations depuis votre{' '}
          <Link href="/compte/profil">profil</Link>.
        </p>
        <p>
          Pour toute autre demande, écrivez-nous : l’identité est vérifiée avant d’y répondre. Vous
          pouvez aussi saisir l’APDP.
        </p>
      </>
    ),
  },
  {
    id: 'securite',
    title: 'Sécurité',
    content: (
      <p>
        Connexions chiffrées (HTTPS), mots de passe et codes conservés sous forme d’empreinte,
        documents dans un stockage privé lus par des liens temporaires, actions sensibles inscrites
        dans un journal.
      </p>
    ),
  },
  {
    id: 'cookies',
    title: 'Cookies',
    content: (
      <p>
        Seulement les cookies nécessaires : la session de connexion et, pendant une connexion avec
        Google, deux cookies techniques de quelques minutes. Aucun cookie publicitaire ni de mesure
        d’audience.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Politique de confidentialité"
      version="Version du 4 décembre 2026"
      sections={sections}
    />
  );
}
