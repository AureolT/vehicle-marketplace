import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/button';
import { AccountFrame } from '../_components/frames';
import { Icon, type IconName } from '../_components/icons';
import { Badge, Panel, PhotoPlaceholder, Stat, type Tone } from '../_components/ui';

export const metadata: Metadata = { title: 'Tableau de bord du propriétaire' };

const todo: { icon: IconName; text: string; detail: string; href: string; tone: string }[] = [
  {
    icon: 'clock',
    text: 'Une demande de réservation à traiter',
    detail: 'Rodrigue A. · Corolla · 12 → 19 déc. · expire dans 3 h',
    href: '/maquettes/espace/demande',
    tone: 'bg-accent-subtle text-primary',
  },
  {
    icon: 'camera',
    text: 'État des lieux de retour aujourd’hui, 9 h',
    detail: 'Corolla · Aïcha B. · Cadjèhoun',
    href: '/maquettes/espace/retour',
    tone: 'bg-brand-subtle text-brand',
  },
  {
    icon: 'document',
    text: 'Visite technique de la Corolla à renouveler',
    detail: 'Expire dans 25 jours : l’annonce sera suspendue à l’échéance',
    href: '/compte/vehicules',
    tone: 'bg-danger-subtle text-danger',
  },
];

const myVehicles: { name: string; status: string; tone: Tone; detail: string; action?: string }[] =
  [
    {
      name: 'Toyota Corolla 2018',
      status: 'Publiée',
      tone: 'success',
      detail: '25 000 FCFA / jour · louée 18 jours en novembre',
    },
    {
      name: 'Peugeot 301 2016',
      status: 'Brouillon',
      tone: 'neutral',
      detail: 'Il manque 2 photos et la carte grise',
      action: 'Terminer l’annonce',
    },
  ];

export default function OwnerDashboardMockup() {
  return (
    <AccountFrame space="owner" active="Tableau de bord">
      <div className="flex flex-col gap-2">
        <h1 className="text-h1">Bonjour Koffi</h1>
        <div className="flex flex-wrap gap-2">
          <Badge tone="brand">Propriétaire</Badge>
          <Badge tone="success">Identité vérifiée</Badge>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Demandes" value="1" hint="à traiter" />
        <Stat label="Prochain départ" value="12 déc." hint="Corolla" />
        <Stat label="Gagné" value="412 000" hint="FCFA en novembre" />
        <Stat label="Note" value="4,8" hint="23 avis" />
      </div>

      <Panel title="À faire">
        <ul className="flex flex-col gap-1">
          {todo.map(({ icon, text, detail, href, tone }) => (
            <li key={text}>
              <Link href={href} className="flex items-center gap-3 rounded-md p-2 hover:bg-subtle">
                <span
                  className={`flex size-10 shrink-0 items-center justify-center rounded-md ${tone}`}
                >
                  <Icon name={icon} className="size-5" />
                </span>
                <span className="flex flex-1 flex-col">
                  <span className="text-small font-medium">{text}</span>
                  <span className="text-caption text-secondary">{detail}</span>
                </span>
                <Icon name="chevron" className="size-4 text-secondary" />
              </Link>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel
        title="Mes véhicules"
        action={
          <Link href="/compte/vehicules/nouveau" className="text-small font-medium text-brand">
            Ajouter un véhicule
          </Link>
        }
      >
        <ul className="flex flex-col gap-3">
          {myVehicles.map(({ name, status, tone, detail, action }, index) => (
            <li key={name} className="flex items-center gap-3">
              <PhotoPlaceholder label={name} tone={index} className="w-20 shrink-0" />
              <span className="flex flex-1 flex-col gap-1">
                <span className="text-small font-medium">{name}</span>
                <span className="text-caption text-secondary">{detail}</span>
                <Badge tone={tone}>{status}</Badge>
              </span>
              {action && (
                <Link
                  href="/compte/vehicules"
                  className={buttonClasses({ variant: 'secondary', size: 'sm' })}
                >
                  {action}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </Panel>

      <section className="flex flex-col items-start gap-3 rounded-lg bg-accent-subtle p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <h2 className="text-h3">Plusieurs véhicules ou une équipe ?</h2>
          <p className="text-small text-secondary">
            Créez une agence : un gérant pour le quotidien, des chauffeurs, des versements au nom de
            votre société.
          </p>
        </div>
        <Link
          href="/compte/agences/nouvelle"
          className={buttonClasses({ variant: 'secondary', size: 'sm' })}
        >
          Créer une agence
        </Link>
      </section>
    </AccountFrame>
  );
}
