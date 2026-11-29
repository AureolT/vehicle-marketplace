import type { Metadata } from 'next';
import { Button } from '@/components/ui/button';
import { SelectField } from '@/components/ui/select-field';
import { cx } from '@/lib/cx';
import { AccountFrame, PageHeading } from '../../_components/frames';
import { Panel } from '../../_components/ui';

export const metadata: Metadata = { title: 'Calendrier' };

type DayKind = 'free' | 'booked' | 'pending' | 'blocked';

const ranges: { from: number; to: number; kind: DayKind; label: string }[] = [
  { from: 1, to: 3, kind: 'booked', label: 'Aïcha B.' },
  { from: 5, to: 8, kind: 'booked', label: 'Nadège H.' },
  { from: 12, to: 19, kind: 'pending', label: 'Rodrigue A. (demande)' },
  { from: 24, to: 25, kind: 'blocked', label: 'Indisponible' },
];

const styles: Record<DayKind, string> = {
  free: 'bg-surface',
  booked: 'bg-brand text-on-brand',
  pending: 'bg-accent-subtle',
  blocked: 'bg-subtle text-secondary line-through',
};

const legend: { kind: DayKind; label: string }[] = [
  { kind: 'free', label: 'Libre' },
  { kind: 'booked', label: 'Réservé' },
  { kind: 'pending', label: 'Demande en attente' },
  { kind: 'blocked', label: 'Bloqué par vous' },
];

const weekdays = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];

function kindOf(day: number): DayKind {
  return ranges.find(({ from, to }) => day >= from && day <= to)?.kind ?? 'free';
}

export default function CalendarMockup() {
  const offset = (new Date(Date.UTC(2026, 11, 1)).getUTCDay() + 6) % 7;
  const days = Array.from({ length: 31 }, (_, index) => index + 1);
  return (
    <AccountFrame space="agency" active="Calendrier">
      <PageHeading
        title="Calendrier"
        intro="Bloquez les jours où le véhicule n’est pas disponible : il disparaît des recherches sur ces dates."
      />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SelectField
          label="Véhicule"
          defaultValue="rav4"
          className="w-full sm:w-80"
          options={[
            { value: 'rav4', label: 'Toyota RAV4 · 40 000 FCFA/jour' },
            { value: 'prado', label: 'Land Cruiser Prado · 75 000 FCFA/jour' },
          ]}
        />
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" aria-label="Mois précédent">
            ←
          </Button>
          <span className="w-32 text-center text-body font-semibold">Décembre 2026</span>
          <Button variant="secondary" size="sm" aria-label="Mois suivant">
            →
          </Button>
        </div>
      </div>

      <Panel>
        <div role="group" aria-label="Décembre 2026" className="grid grid-cols-7 gap-1 text-center">
          {weekdays.map((day) => (
            <span key={day} aria-hidden="true" className="py-1 text-caption text-secondary">
              {day}
            </span>
          ))}
          {Array.from({ length: offset }, (_, index) => (
            <span key={`vide-${index}`} />
          ))}
          {days.map((day) => {
            const kind = kindOf(day);
            return (
              <button
                key={day}
                type="button"
                aria-label={`${day} décembre : ${legend.find((item) => item.kind === kind)?.label}`}
                className={cx(
                  'flex aspect-square flex-col items-center justify-center rounded-md border border-default text-small focus-visible:outline-2 focus-visible:outline-focus sm:aspect-[4/3]',
                  styles[kind],
                )}
              >
                {day}
              </button>
            );
          })}
        </div>
        <ul className="flex flex-wrap gap-4 text-caption">
          {legend.map(({ kind, label }) => (
            <li key={kind} className="flex items-center gap-1.5">
              <span className={cx('size-3 rounded-sm border border-default', styles[kind])} />
              {label}
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Ce mois-ci">
        <ul className="flex flex-col gap-2 text-small">
          {ranges.map(({ from, to, label, kind }) => (
            <li key={from} className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <span className={cx('size-3 rounded-sm border border-default', styles[kind])} />
                {label}
              </span>
              <span className="text-secondary">
                {from} → {to} déc.
              </span>
            </li>
          ))}
        </ul>
        <Button variant="secondary">Bloquer des dates</Button>
      </Panel>
    </AccountFrame>
  );
}
