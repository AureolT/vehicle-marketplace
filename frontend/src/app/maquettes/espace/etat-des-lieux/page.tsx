import type { Metadata } from 'next';
import { Button } from '@/components/ui/button';
import { SelectField } from '@/components/ui/select-field';
import { TextField } from '@/components/ui/text-field';
import { inspectionPhotos } from '../../_components/data';
import { AccountFrame, PageHeading } from '../../_components/frames';
import { Icon } from '../../_components/icons';
import { Panel, PhotoPlaceholder } from '../../_components/ui';

export const metadata: Metadata = { title: 'Saisie de l’état des lieux' };

const taken = 6;

export default function InspectionCaptureMockup() {
  return (
    <AccountFrame space="agency" active="Tableau de bord">
      <PageHeading
        title="État des lieux de départ"
        intro="Toyota RAV4 · Aïcha B. · aujourd’hui 9 h"
        back={{ href: '/maquettes/espace/tableau-de-bord', label: 'Tableau de bord' }}
      />

      <Panel
        title="Photos"
        action={
          <span className="text-small text-secondary">
            {taken} / {inspectionPhotos.length}
          </span>
        }
      >
        <p className="text-small text-secondary">
          Prenez les photos avec le locataire à côté de vous. Elles sont horodatées et ne peuvent
          pas venir de la galerie.
        </p>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {inspectionPhotos.map((label, index) => (
            <li key={label} className="flex flex-col gap-1">
              {index < taken ? (
                <PhotoPlaceholder label={label} tone={index} />
              ) : (
                <button
                  type="button"
                  className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed border-strong text-caption text-secondary hover:bg-subtle"
                >
                  <Icon name="camera" />
                  Prendre
                </button>
              )}
              <span className="flex items-center gap-1 text-caption font-medium">
                {index < taken && <Icon name="check" className="size-3.5 text-success" />}
                {label}
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Relevés">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Kilométrage"
            inputMode="numeric"
            defaultValue="52 410"
            hint="Lu au compteur"
          />
          <SelectField
            label="Carburant"
            defaultValue="3/4"
            options={['Réserve', '1/4', '1/2', '3/4', 'Plein'].map((value) => ({
              value,
              label: value,
            }))}
          />
        </div>
      </Panel>

      <Panel title="Dégâts déjà présents">
        <p className="text-small text-secondary">
          Notez chaque rayure, choc ou défaut visible : ce qui n’est pas noté ne pourra pas être
          retenu au retour.
        </p>
        <Button variant="secondary">
          <Icon name="camera" />
          Ajouter un dégât
        </Button>
      </Panel>

      <div className="flex flex-col gap-2">
        <Button fullWidth disabled>
          Signer et envoyer au locataire
        </Button>
        <p className="text-center text-caption text-secondary">
          Encore 2 photos à prendre. Le locataire signe ensuite depuis son téléphone ; le versement
          part dès sa signature.
        </p>
      </div>
    </AccountFrame>
  );
}
