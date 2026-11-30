import type { Metadata } from 'next';
import { Button } from '@/components/ui/button';
import { SelectField } from '@/components/ui/select-field';
import { TextField } from '@/components/ui/text-field';
import { booking, inspectionPhotos } from '../../_components/data';
import { AccountFrame, PageHeading } from '../../_components/frames';
import { Icon } from '../../_components/icons';
import { Panel, PhotoPlaceholder, PriceLines } from '../../_components/ui';

export const metadata: Metadata = { title: 'État des lieux de retour' };

const retained = 25_000;

export default function ReturnCaptureMockup() {
  return (
    <AccountFrame space="owner" active="Tableau de bord">
      <PageHeading
        title="État des lieux de retour"
        intro="Toyota Corolla · Rodrigue A. · aujourd’hui, 9 h"
        back={{ href: '/maquettes/proprietaire', label: 'Tableau de bord' }}
      />

      <Panel title="Relevés">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Kilométrage"
            inputMode="numeric"
            defaultValue="85 498"
            hint="Départ : 84 312 km · 1 186 km parcourus, 1 400 inclus"
          />
          <SelectField
            label="Carburant"
            defaultValue="3/4"
            options={['Réserve', '1/4', '1/2', '3/4', 'Plein'].map((value) => ({
              value,
              label: value === '3/4' ? '3/4 (comme au départ)' : value,
            }))}
          />
        </div>
      </Panel>

      <Panel title="Photos" action={<span className="text-small text-secondary">8 / 8</span>}>
        <p className="text-small text-secondary">
          Reprenez les mêmes vues qu’au départ : la photo de départ s’affiche en petit pour vous
          guider.
        </p>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {inspectionPhotos.map((label, index) => (
            <li key={label} className="flex flex-col gap-1">
              <div className="relative">
                <PhotoPlaceholder label={`${label}, retour`} tone={index} />
                <PhotoPlaceholder
                  label={`${label}, départ`}
                  tone={index + 1}
                  className="absolute right-1.5 bottom-1.5 w-1/3 ring-2 ring-[var(--color-bg-surface)]"
                />
              </div>
              <span className="flex items-center gap-1 text-caption font-medium">
                <Icon name="check" className="size-3.5 text-success" />
                {label}
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Nouveaux dégâts (1)">
        <div className="flex flex-col gap-4 rounded-md border border-default p-4">
          <div className="flex gap-3">
            <PhotoPlaceholder
              label="Rayure portière arrière droite"
              tone={1}
              className="w-24 shrink-0"
            />
            <p className="text-small">
              Rayure de 15 cm sur la portière arrière droite
              <span className="block text-caption text-secondary">Photo du 19/12 à 9 h 14</span>
            </p>
          </div>
          <TextField
            label="Montant demandé sur la caution (FCFA)"
            inputMode="numeric"
            defaultValue="25 000"
            hint="Joignez un devis ou une facture : le locataire et Dohoun le verront."
          />
          <button
            type="button"
            className="flex w-fit items-center gap-2 text-small font-medium text-brand"
          >
            <Icon name="document" className="size-4" />
            Devis_carrosserie.pdf · remplacer
          </button>
        </div>
        <Button variant="secondary" className="self-start">
          <Icon name="camera" />
          Ajouter un dégât
        </Button>
      </Panel>

      <Panel title="Caution">
        <PriceLines
          lines={[
            { label: 'Caution versée', amount: booking.deposit },
            { label: 'Retenue demandée', amount: -retained, tone: 'danger' },
          ]}
          total={booking.deposit - retained}
          totalLabel="Restitué au locataire"
        />
      </Panel>

      <div className="flex flex-col gap-2">
        <Button fullWidth>Signer et envoyer au locataire</Button>
        <p className="text-center text-caption text-secondary">
          Le locataire accepte ou conteste depuis son téléphone. Sans retenue, la caution lui est
          rendue dès sa signature ; en cas de contestation, Dohoun tranche à partir des photos.
        </p>
      </div>
    </AccountFrame>
  );
}
