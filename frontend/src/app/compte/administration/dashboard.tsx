'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { ADMIN_HOME, type AdminDashboard, age } from '@/lib/admin';
import { api, call } from '@/lib/api/client';
import { formatDeadline } from '@/lib/bookings';
import { TIME_ZONE } from '@/lib/calendar';
import { cx } from '@/lib/cx';
import { formatFcfa } from '@/lib/vehicles';

interface Queue {
  label: string;
  count: number;
  detail: string | null;
  href?: string;
  urgent?: boolean;
}

const oldest = (oldestAt: string | null, verb = 'en attente depuis') =>
  oldestAt ? `Le plus ancien ${verb} ${age(oldestAt)}` : null;

function queuesOf({ queues }: AdminDashboard): Queue[] {
  const verifications = `${ADMIN_HOME}/verifications`;
  return [
    {
      label: 'Identités et permis à vérifier',
      count: queues.people.count,
      detail: oldest(queues.people.oldestAt),
      href: verifications,
    },
    {
      label: 'Agences à vérifier',
      count: queues.agencies.count,
      detail: oldest(queues.agencies.oldestAt),
      href: verifications,
    },
    {
      label: 'Véhicules à contrôler',
      count: queues.vehicles.count,
      detail: oldest(queues.vehicles.oldestAt),
      href: verifications,
    },
    {
      label: 'Litiges ouverts',
      count: queues.disputes.count,
      detail:
        queues.disputes.overdue > 0
          ? `${queues.disputes.overdue} décision${queues.disputes.overdue > 1 ? 's' : ''} en retard`
          : queues.disputes.nextDecisionBy
            ? `Prochaine décision due le ${formatDeadline(queues.disputes.nextDecisionBy)}`
            : null,
      href: `${ADMIN_HOME}/litiges`,
      urgent: queues.disputes.overdue > 0,
    },
    {
      label: 'Avis signalés',
      count: queues.reviews.count,
      detail: oldest(queues.reviews.oldestAt, 'signalement attend depuis'),
      href: `${ADMIN_HOME}/avis`,
    },
    {
      label: 'Virements à corriger',
      count: queues.transfers.count,
      detail:
        queues.transfers.waitingBalance > 0
          ? `${queues.transfers.waitingBalance} en attente de solde${queues.transfers.waitingSince ? ` depuis ${age(queues.transfers.waitingSince)}` : ''}`
          : oldest(queues.transfers.oldestAt),
      href: `${ADMIN_HOME}/argent`,
      urgent: queues.transfers.count > 0,
    },
    {
      label: 'Paiements mis de côté',
      count: queues.setAsidePayments.count,
      detail: oldest(queues.setAsidePayments.oldestAt),
      href: `${ADMIN_HOME}/argent`,
      urgent: queues.setAsidePayments.count > 0,
    },
  ];
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border border-default bg-surface p-4">
      <dt className="text-caption text-secondary">{label}</dt>
      <dd className="text-h3">{value}</dd>
      {hint && <dd className="text-caption text-secondary">{hint}</dd>}
    </div>
  );
}

function QueueRow({ queue }: { queue: Queue }) {
  const content = (
    <>
      <span className="flex flex-1 flex-col">
        <span className="text-small font-medium">{queue.label}</span>
        {queue.count === 0 ? (
          <span className="text-caption text-secondary">Rien à traiter</span>
        ) : (
          queue.detail && (
            <span className={cx('text-caption', queue.urgent ? 'text-danger' : 'text-secondary')}>
              {queue.detail}
            </span>
          )
        )}
      </span>
      <span
        className={cx(
          'min-w-8 rounded-full px-2 py-0.5 text-center text-small font-medium',
          queue.count === 0
            ? 'bg-subtle text-secondary'
            : queue.urgent
              ? 'bg-danger-subtle text-danger'
              : 'bg-accent-subtle text-primary',
        )}
      >
        {queue.count}
      </span>
    </>
  );
  return (
    <li className="border-t border-default first:border-t-0">
      {queue.href ? (
        <Link
          href={queue.href}
          className="flex items-center gap-3 rounded-sm py-3 hover:text-brand focus-visible:outline-2 focus-visible:outline-focus"
        >
          {content}
        </Link>
      ) : (
        <div className="flex items-center gap-3 py-3">{content}</div>
      )}
    </li>
  );
}

const monthFormat = new Intl.DateTimeFormat('fr-FR', {
  month: 'long',
  year: 'numeric',
  timeZone: TIME_ZONE,
});

// Tableau de bord de l'opératrice (CU-ADM-01) : les files de travail et les chiffres du mois.
export function Dashboard() {
  const [data, setData] = useState<AdminDashboard | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void call(api.GET('/api/v1/admin/dashboard')).then((result) =>
      result.ok ? setData(result.data) : setFailed(true),
    );
  }, []);

  if (failed) {
    return <FormAlert>Impossible de charger le tableau de bord. Réessayez plus tard.</FormAlert>;
  }
  if (!data) return <p className="text-body text-secondary">Chargement…</p>;
  const { month } = data;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-h1">Tableau de bord</h1>
      <section aria-labelledby="month-title" className="flex flex-col gap-3">
        <h2 id="month-title" className="text-h3">
          {monthFormat.format(new Date(month.from)).replace(/^./, (c) => c.toUpperCase())}
        </h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Réservations confirmées" value={String(month.confirmedBookings)} />
          <Stat label="Paiements reçus" value={formatFcfa(month.paidAmount)} />
          <Stat label="Commission" value={formatFcfa(month.commissionAmount)} />
          <Stat
            label="Annonces publiées"
            value={String(month.publishedListings)}
            hint={`dont ${month.publishedByAgencies} d’agences`}
          />
        </dl>
      </section>
      <Card title="Files de travail">
        <ul className="flex flex-col" aria-label="Files de travail">
          {queuesOf(data).map((queue) => (
            <QueueRow key={queue.label} queue={queue} />
          ))}
        </ul>
      </Card>
    </div>
  );
}
