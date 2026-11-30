import type { Metadata } from 'next';
import { Button } from '@/components/ui/button';
import { PublicFrame } from '../_components/frames';
import { Icon, type IconName } from '../_components/icons';
import { Panel } from '../_components/ui';

export const metadata: Metadata = { title: 'Aide' };

const topics: { icon: IconName; title: string; questions: [string, string][] }[] = [
  {
    icon: 'search',
    title: 'Louer un véhicule',
    questions: [
      [
        'Que faut-il pour louer ?',
        'Un compte avec une adresse e-mail confirmée, un numéro de mobile vérifié et une pièce d’identité. Si vous conduisez vous-même, votre permis de conduire est aussi vérifié avant la première réservation.',
      ],
      [
        'Quand est-ce que je paie ?',
        'Seulement après l’accord du propriétaire, qui a 24 h pour répondre. Vous avez ensuite 12 h pour payer par Mobile Money ou par carte.',
      ],
      [
        'Puis-je louer avec chauffeur ?',
        'Oui, quand l’annonce le propose. Le prix du chauffeur par jour est indiqué sur la fiche et ajouté au total.',
      ],
    ],
  },
  {
    icon: 'wallet',
    title: 'Paiement, caution et annulation',
    questions: [
      [
        'Mon argent est-il en sécurité ?',
        'Oui. Dohoun conserve le paiement et ne le verse au propriétaire qu’au départ de la location, quand vous avez signé l’état des lieux.',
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
    icon: 'car',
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
    icon: 'shield',
    title: 'En cas de problème',
    questions: [
      [
        'Le véhicule ne m’a pas été remis',
        'Signalez-le depuis votre réservation : vous êtes remboursé intégralement.',
      ],
      [
        'Je ne suis pas d’accord avec une retenue',
        'Contestez-la depuis l’état des lieux de retour. Une opératrice compare les photos de départ et de retour et décide sous 48 h.',
      ],
    ],
  },
];

export default function HelpMockup() {
  return (
    <PublicFrame>
      <section className="flex flex-col gap-4">
        <h1 className="text-h1">Comment pouvons-nous vous aider ?</h1>
        <label className="flex h-12 items-center gap-3 rounded-md border border-strong bg-surface px-4 focus-within:outline-2 focus-within:outline-focus">
          <Icon name="search" className="text-secondary" />
          <span className="sr-only">Rechercher dans l’aide</span>
          <input
            type="search"
            placeholder="Caution, annulation, documents…"
            className="h-full flex-1 bg-transparent text-body outline-none placeholder:text-secondary"
          />
        </label>
      </section>

      {topics.map(({ icon, title, questions }) => (
        <section key={title} className="flex flex-col gap-3">
          <h2 className="flex items-center gap-2 text-h3">
            <span className="flex size-8 items-center justify-center rounded-md bg-brand-subtle text-brand">
              <Icon name={icon} className="size-4" />
            </span>
            {title}
          </h2>
          <div className="flex flex-col rounded-lg border border-default bg-surface">
            {questions.map(([question, answer]) => (
              <details key={question} className="group border-t border-default first:border-t-0">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-body font-medium focus-visible:outline-2 focus-visible:outline-focus">
                  {question}
                  <Icon
                    name="chevron"
                    className="size-4 rotate-90 text-secondary transition-transform group-open:-rotate-90"
                  />
                </summary>
                <p className="px-5 pb-4 text-small text-secondary">{answer}</p>
              </details>
            ))}
          </div>
        </section>
      ))}

      <Panel title="Vous n’avez pas trouvé ?">
        <p className="text-small text-secondary">
          Écrivez-nous depuis votre compte : la réservation concernée est jointe automatiquement.
          Réponse sous 24 h, 7 jours sur 7.
        </p>
        <Button className="self-start">
          <Icon name="message" />
          Écrire à l’équipe Dohoun
        </Button>
      </Panel>
    </PublicFrame>
  );
}
