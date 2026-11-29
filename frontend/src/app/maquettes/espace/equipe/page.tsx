import type { Metadata } from 'next';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { AccountFrame, PageHeading } from '../../_components/frames';
import { Icon } from '../../_components/icons';
import { Avatar, Badge, Choice, Panel, type Tone } from '../../_components/ui';

export const metadata: Metadata = { title: 'Équipe de l’agence' };

const members: { name: string; role: string; tone: Tone; detail: string; you?: boolean }[] = [
  {
    name: 'Adjoa Houénou',
    role: 'Titulaire',
    tone: 'brand',
    detail: 'Compte de versement, gérant, fermeture de l’agence',
    you: true,
  },
  {
    name: 'Brice Zinsou',
    role: 'Gérant',
    tone: 'info',
    detail: 'Véhicules, tarifs, demandes, états des lieux, chauffeurs',
  },
  {
    name: 'Paul Hounkpè',
    role: 'Chauffeur',
    tone: 'neutral',
    detail: '2 missions à venir',
  },
];

export default function TeamMockup() {
  return (
    <AccountFrame space="agency" active="Équipe">
      <PageHeading
        title="Équipe"
        intro="Chacun ne voit que ce que son rôle lui permet. Vous voyez tout ce que fait l’équipe."
      />

      <Panel title="Membres (3)">
        <ul className="flex flex-col">
          {members.map(({ name, role, tone, detail, you }) => (
            <li
              key={name}
              className="flex items-center gap-3 border-t border-default py-3 first:border-t-0 first:pt-0"
            >
              <Avatar name={name} />
              <span className="flex flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2 text-small font-medium">
                  {name}
                  {you && <span className="text-caption text-secondary">(vous)</span>}
                  <Badge tone={tone}>{role}</Badge>
                </span>
                <span className="text-caption text-secondary">{detail}</span>
              </span>
              {!you && (
                <Button variant="ghost" size="sm">
                  Retirer
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Invitation en attente">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-full bg-subtle text-secondary">
            <Icon name="phone" />
          </span>
          <span className="flex flex-1 flex-col">
            <span className="text-small font-medium">+229 01 66 •• •• 21 · Chauffeur</span>
            <span className="text-caption text-secondary">
              Envoyée par SMS il y a 2 jours · valable encore 5 jours
            </span>
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm">
              Renvoyer
            </Button>
            <Button variant="ghost" size="sm">
              Annuler
            </Button>
          </div>
        </div>
      </Panel>

      <Panel title="Inviter un membre">
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-2 text-small font-medium">Rôle</legend>
          <Choice
            name="role"
            value="chauffeur"
            title="Chauffeur"
            detail="Ne voit que ses missions"
            defaultChecked
          />
          <Choice
            name="role"
            value="gerant"
            title="Remplacer le gérant"
            detail="Brice Zinsou perd son rôle quand le nouveau gérant accepte"
          />
        </fieldset>
        <TextField
          label="Numéro de mobile"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder="01 66 00 00 00"
          hint="Indicatif +229. La personne reçoit un code par SMS et doit avoir un compte vérifié."
        />
        <Button className="self-start">Envoyer l’invitation</Button>
      </Panel>

      <Panel title="Titularité">
        <p className="text-small text-secondary">
          Une agence a toujours un seul titulaire. Pour quitter l’agence, transférez d’abord la
          titularité à un membre vérifié.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" size="sm">
            Transférer la titularité
          </Button>
          <Button variant="ghost" size="sm">
            Suspendre l’agence
          </Button>
        </div>
      </Panel>
    </AccountFrame>
  );
}
