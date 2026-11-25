import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { Logo } from '@/components/brand/logo';
import { Button, type ButtonVariant } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';

export const metadata: Metadata = {
  title: 'Design system',
  robots: { index: false, follow: false },
};

const colors = [
  { name: 'bg-brand', className: 'bg-brand', value: '#0F5D4A' },
  { name: 'bg-brand-hover', className: 'bg-brand-hover', value: '#0B4738' },
  { name: 'bg-accent', className: 'bg-accent', value: '#E3A33B' },
  { name: 'bg-canvas', className: 'bg-canvas', value: '#FAF7F2' },
  { name: 'bg-surface', className: 'bg-surface', value: '#FFFFFF' },
  { name: 'bg-subtle', className: 'bg-subtle', value: '#F1EDE6' },
  { name: 'bg-brand-subtle', className: 'bg-brand-subtle', value: '#ECF6F2' },
  { name: 'bg-accent-subtle', className: 'bg-accent-subtle', value: '#FDF6E9' },
  { name: 'bg-success-subtle', className: 'bg-success-subtle', value: '#ECFDF3' },
  { name: 'bg-danger-subtle', className: 'bg-danger-subtle', value: '#FEF3F2' },
];

const textStyles = [
  'text-display',
  'text-h1',
  'text-h2',
  'text-h3',
  'text-body-lg',
  'text-body',
  'text-small',
  'text-caption',
];

const variants: ButtonVariant[] = ['primary', 'secondary', 'accent', 'ghost'];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-h2">{title}</h2>
      {children}
    </section>
  );
}

export default function DesignSystemPage() {
  if (process.env.NODE_ENV === 'production') notFound();

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-12 px-5 py-10 sm:px-8">
      <header className="flex flex-col gap-2">
        <Logo className="text-display" />
        <p className="text-body-lg text-secondary">
          Design system — aperçu des fondations et composants.
        </p>
      </header>

      <Section title="Couleurs">
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-5">
          {colors.map((color) => (
            <li
              key={color.name}
              className="overflow-hidden rounded-lg border border-default bg-surface"
            >
              <div className={`h-16 ${color.className}`} />
              <div className="p-3">
                <p className="text-small font-medium">{color.name}</p>
                <p className="text-caption text-secondary">{color.value}</p>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Typographie">
        <ul className="flex flex-col gap-3">
          {textStyles.map((style) => (
            <li key={style} className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-6">
              <span className="w-32 shrink-0 text-caption text-secondary">{style}</span>
              <span className={style}>Une voiture fiable pour votre trajet à Cotonou</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Boutons">
        {(['md', 'sm'] as const).map((size) => (
          <div key={size} className="flex flex-wrap items-center gap-3">
            {variants.map((variant) => (
              <Button key={variant} variant={variant} size={size}>
                {variant}
              </Button>
            ))}
            <Button size={size} disabled>
              désactivé
            </Button>
            <Button size={size} loading>
              chargement
            </Button>
          </div>
        ))}
        <Button fullWidth>Pleine largeur (mobile)</Button>
      </Section>

      <Section title="Champs">
        <div className="grid gap-6 sm:grid-cols-2">
          <TextField
            label="Ville de départ"
            placeholder="Cotonou"
            hint="Ville où vous récupérez le véhicule"
          />
          <TextField
            label="Numéro de téléphone"
            type="tel"
            placeholder="+229 01 00 00 00 00"
            required
          />
          <TextField
            label="E-mail"
            type="email"
            defaultValue="adresse@invalide"
            error="Adresse e-mail invalide"
          />
          <TextField label="Champ désactivé" defaultValue="Non modifiable" disabled />
        </div>
      </Section>
    </main>
  );
}
