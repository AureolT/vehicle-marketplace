import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { loadBetaStatus } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Aide' };

const topics: { title: string; questions: [string, string][] }[] = [
  {
    title: 'Louer un véhicule',
    questions: [
      [
        'Que faut-il pour louer ?',
        'Un compte avec une adresse e-mail confirmée, un numéro de mobile vérifié et une pièce d’identité. Si vous conduisez vous-même, votre permis de conduire est aussi vérifié avant la première réservation.',
      ],
      [
        'Quand est-ce que je paie ?',
        'Seulement après l’accord du propriétaire, qui a 24 h pour répondre. Vous avez ensuite 12 h pour payer par Mobile Money.',
      ],
      [
        'Puis-je louer avec chauffeur ?',
        'Oui, quand l’annonce le propose. Le prix du chauffeur par jour est indiqué sur la fiche et ajouté au total.',
      ],
    ],
  },
  {
    title: 'Paiement, caution et annulation',
    questions: [
      [
        'Mon argent est-il en sécurité ?',
        'Oui. Dohoun conserve le paiement et ne le verse au propriétaire qu’au départ de la location, quand l’état des lieux de départ est signé par les deux parties.',
      ],
      [
        'Comment fonctionne la caution ?',
        'Elle est payée avec la location et vous est rendue après l’état des lieux de retour, sauf dégât constaté. Vous pouvez contester une retenue : le montant reste bloqué jusqu’à la décision de Dohoun.',
      ],
      [
        'Puis-je annuler ?',
        'Oui. Jusqu’à 48 h avant le départ, tout vous est remboursé. Ensuite, 50 % du prix de la location est retenu ; la caution vous est toujours rendue.',
      ],
    ],
  },
  {
    title: 'Mettre mon véhicule en location',
    questions: [
      [
        'Quels documents faut-il ?',
        'Votre pièce d’identité, puis pour chaque véhicule la carte grise, l’assurance et la visite technique en cours de validité.',
      ],
      [
        'Combien coûte Dohoun ?',
        'Rien à l’inscription. Une commission de 10 % est déduite du prix de la location au moment du versement.',
      ],
      [
        'Quand suis-je payé ?',
        'Automatiquement, au départ de la location, dès que l’état des lieux est signé par vous et par le locataire.',
      ],
    ],
  },
  {
    title: 'En cas de problème',
    questions: [
      [
        'Le véhicule ne m’a pas été remis',
        'Signalez-le depuis votre réservation : vous êtes remboursé intégralement.',
      ],
      [
        'Je ne suis pas d’accord avec une retenue ou un dégât',
        'Ouvrez un litige depuis la réservation. L’autre partie a 48 h pour répondre, puis une opératrice compare les états des lieux et décide.',
      ],
    ],
  },
  {
    title: 'Bêta et compte',
    questions: [
      [
        'Comment obtenir un code d’invitation ?',
        'Pendant la bêta, Dohoun est ouvert à Cotonou sur invitation. Demandez un code à l’adresse de contact ci-dessous. Si une agence vous a invité, inscrivez-vous avec le numéro qu’elle a utilisé.',
      ],
      [
        'Comment récupérer ou supprimer mes données ?',
        'Depuis « Mes données », dans votre profil : copie de vos données en un fichier ZIP, ou suppression de votre compte.',
      ],
    ],
  },
];

async function Contact() {
  await connection();
  const { contactEmail } = await loadBetaStatus();
  if (!contactEmail) return null;
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-default bg-surface p-5">
      <h2 className="text-h3">Vous n’avez pas trouvé ?</h2>
      <p className="text-small text-secondary">
        Écrivez-nous à{' '}
        <a
          href={`mailto:${contactEmail}`}
          className="font-medium text-brand underline underline-offset-4"
        >
          {contactEmail}
        </a>
        , en indiquant la référence de la réservation s’il y en a une.
      </p>
    </section>
  );
}

export default function HelpPage() {
  return (
    <>
      <h1 className="text-h1">Comment pouvons-nous vous aider ?</h1>
      {topics.map(({ title, questions }) => (
        <section key={title} className="flex flex-col gap-3">
          <h2 className="text-h3">{title}</h2>
          <div className="flex flex-col rounded-lg border border-default bg-surface">
            {questions.map(([question, answer]) => (
              <details key={question} className="border-t border-default first:border-t-0">
                <summary className="cursor-pointer px-5 py-4 text-body font-medium focus-visible:outline-2 focus-visible:outline-focus">
                  {question}
                </summary>
                <p className="px-5 pb-4 text-small text-secondary">{answer}</p>
              </details>
            ))}
          </div>
        </section>
      ))}
      <p className="text-small text-secondary">
        Les règles complètes sont dans les{' '}
        <Link href="/conditions" className="font-medium text-brand underline underline-offset-4">
          conditions d’utilisation
        </Link>
        .
      </p>
      <Suspense>
        <Contact />
      </Suspense>
    </>
  );
}
