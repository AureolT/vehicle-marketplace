import { describe, expect, it } from 'vitest';
import { formatAge, lateQueues, operatorAlertEmail } from './operator-alerts.js';

const now = new Date('2026-12-04T12:00:00.000Z');
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3600 * 1000).toISOString();
const empty = { count: 0, oldestAt: null };

const dashboard = (queues: Record<string, unknown> = {}) =>
  ({
    queues: {
      people: empty,
      agencies: empty,
      vehicles: empty,
      disputes: { count: 0, oldestAt: null, nextDecisionBy: null, overdue: 0 },
      reviews: empty,
      transfers: { count: 0, oldestAt: null, waitingBalance: 0, waitingSince: null },
      setAsidePayments: empty,
      ...queues,
    },
    month: {},
  }) as never;

describe('alerte de l’opératrice', () => {
  it('ne signale rien quand les files sont vides ou récentes', () => {
    expect(lateQueues(dashboard(), now)).toEqual([]);
    expect(
      lateQueues(
        dashboard({
          people: { count: 3, oldestAt: hoursAgo(23) },
          reviews: { count: 1, oldestAt: hoursAgo(47) },
          transfers: { count: 1, oldestAt: hoursAgo(1), waitingBalance: 0, waitingSince: null },
        }),
        now,
      ),
    ).toEqual([]);
  });

  it('signale chaque file au-delà de son délai, dans l’ordre du tableau de bord', () => {
    const late = lateQueues(
      dashboard({
        people: { count: 3, oldestAt: hoursAgo(30) },
        vehicles: { count: 1, oldestAt: hoursAgo(24) },
        disputes: { count: 2, oldestAt: hoursAgo(80), nextDecisionBy: hoursAgo(5), overdue: 2 },
        reviews: { count: 1, oldestAt: hoursAgo(72) },
        transfers: { count: 1, oldestAt: hoursAgo(3), waitingBalance: 0, waitingSince: null },
        setAsidePayments: { count: 1, oldestAt: hoursAgo(25) },
      }),
      now,
    );
    expect(late).toEqual([
      {
        key: 'people',
        label: 'Identités et permis à vérifier',
        detail: '3, le plus ancien attend depuis 30 h',
      },
      {
        key: 'vehicles',
        label: 'Véhicules à contrôler',
        detail: '1, le plus ancien attend depuis 24 h',
      },
      { key: 'disputes', label: 'Litiges', detail: '2 décisions en retard' },
      { key: 'reviews', label: 'Avis signalés', detail: '1, le plus ancien attend depuis 3 jours' },
      {
        key: 'transfers',
        label: 'Virements à corriger',
        detail: '1, le plus ancien attend depuis 3 h',
      },
      {
        key: 'setAsidePayments',
        label: 'Paiements mis de côté',
        detail: '1, le plus ancien attend depuis 25 h',
      },
    ]);
  });

  it('compte les heures puis les jours', () => {
    expect(formatAge(hoursAgo(0), now)).toBe('1 h');
    expect(formatAge(hoursAgo(47.5), now)).toBe('47 h');
    expect(formatAge(hoursAgo(49), now)).toBe('2 jours');
  });

  it('écrit un e-mail sans donnée personnelle, avec le lien du tableau de bord', () => {
    const email = operatorAlertEmail(
      [{ key: 'disputes', label: 'Litiges', detail: '1 décision en retard' }],
      'https://dohoun.bj/compte/administration',
    );
    expect(email.subject).toBe('Dohoun · 1 file en retard');
    expect(email.text).toContain('Une file du tableau de bord attend depuis trop longtemps');
    expect(email.text).toContain('- Litiges : 1 décision en retard');
    expect(email.text).toContain('Tableau de bord : https://dohoun.bj/compte/administration');
  });
});
