import type { AdminDashboardService } from './admin-dashboard.service.js';

type Dashboard = Awaited<ReturnType<AdminDashboardService['dashboard']>>;

// Retard d'une file du tableau de bord (documentation/SURVEILLANCE.md, « Alertes de l'opératrice ») :
// ancienneté du plus ancien élément au-delà de laquelle l'opératrice est prévenue par e-mail.
export const OPERATOR_ALERT_POLICY = {
  verificationHours: 24,
  reportedReviewHours: 48,
  transferHours: 2,
  setAsidePaymentHours: 24,
  // Même liste de files en retard : un rappel par jour au plus.
  repeatAfterHours: 24,
} as const;

export interface LateQueue {
  key: string;
  label: string;
  detail: string;
}

const HOUR_MS = 3600 * 1000;

export function formatAge(fromIso: string, now: Date): string {
  const hours = Math.max(1, Math.floor((now.getTime() - new Date(fromIso).getTime()) / HOUR_MS));
  return hours < 48 ? `${hours} h` : `${Math.floor(hours / 24)} jours`;
}

const olderThan = (iso: string | null, hours: number, now: Date) =>
  iso !== null && now.getTime() - new Date(iso).getTime() >= hours * HOUR_MS;

// Files en retard, dans l'ordre du tableau de bord. Seuls des nombres et des anciennetés : aucune donnée
// personnelle ne part dans l'e-mail.
export function lateQueues({ queues }: Dashboard, now: Date): LateQueue[] {
  const late: LateQueue[] = [];
  const byAge = (
    key: string,
    label: string,
    queue: { count: number; oldestAt: string | null },
    hours: number,
  ) => {
    if (queue.count > 0 && olderThan(queue.oldestAt, hours, now)) {
      late.push({
        key,
        label,
        detail: `${queue.count}, le plus ancien attend depuis ${formatAge(queue.oldestAt!, now)}`,
      });
    }
  };
  const { verificationHours } = OPERATOR_ALERT_POLICY;
  byAge('people', 'Identités et permis à vérifier', queues.people, verificationHours);
  byAge('agencies', 'Agences à vérifier', queues.agencies, verificationHours);
  byAge('vehicles', 'Véhicules à contrôler', queues.vehicles, verificationHours);
  if (queues.disputes.overdue > 0) {
    const plural = queues.disputes.overdue > 1 ? 's' : '';
    late.push({
      key: 'disputes',
      label: 'Litiges',
      detail: `${queues.disputes.overdue} décision${plural} en retard`,
    });
  }
  byAge('reviews', 'Avis signalés', queues.reviews, OPERATOR_ALERT_POLICY.reportedReviewHours);
  byAge('transfers', 'Virements à corriger', queues.transfers, OPERATOR_ALERT_POLICY.transferHours);
  byAge(
    'setAsidePayments',
    'Paiements mis de côté',
    queues.setAsidePayments,
    OPERATOR_ALERT_POLICY.setAsidePaymentHours,
  );
  return late;
}

export function operatorAlertEmail(late: LateQueue[], dashboardUrl: string) {
  const count = late.length;
  const subject = `Dohoun · ${count} file${count > 1 ? 's' : ''} en retard`;
  const text = [
    'Bonjour,',
    '',
    `${count > 1 ? 'Des files' : 'Une file'} du tableau de bord ${count > 1 ? 'attendent' : 'attend'} depuis trop longtemps :`,
    '',
    ...late.map((queue) => `- ${queue.label} : ${queue.detail}`),
    '',
    `Tableau de bord : ${dashboardUrl}`,
    '',
    'Ce message revient une fois par jour tant qu’une file reste en retard, et dès qu’une autre file prend du retard.',
  ].join('\n');
  return { subject, text };
}
