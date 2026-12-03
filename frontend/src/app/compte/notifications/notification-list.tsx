'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { type AppNotification, api, call } from '@/lib/api/client';
import { useCurrentUser } from '@/lib/current-user';
import { cx } from '@/lib/cx';
import { formatDateTime } from '@/lib/labels';

export function NotificationList() {
  const { unreadNotifications, setUnreadNotifications } = useCurrentUser();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    void call(api.GET('/api/v1/notifications', { params: { query: { limit: 20 } } })).then(
      (result) => {
        if (!result.ok) return setState('failed');
        setItems(result.data.data);
        setNextCursor(result.data.nextCursor);
        setUnreadNotifications(result.data.unreadCount);
        setState('ready');
      },
    );
  }, [setUnreadNotifications]);

  async function loadMore() {
    if (!nextCursor) return;
    setLoadingMore(true);
    const result = await call(
      api.GET('/api/v1/notifications', { params: { query: { limit: 20, cursor: nextCursor } } }),
    );
    setLoadingMore(false);
    if (!result.ok) return setState('failed');
    setItems((current) => [...current, ...result.data.data]);
    setNextCursor(result.data.nextCursor);
  }

  function markLocallyRead(ids: string[] | 'all') {
    const now = new Date().toISOString();
    setItems((current) =>
      current.map((item) =>
        !item.readAt && (ids === 'all' || ids.includes(item.id)) ? { ...item, readAt: now } : item,
      ),
    );
  }

  async function markRead(notification: AppNotification) {
    if (notification.readAt) return;
    markLocallyRead([notification.id]);
    setUnreadNotifications(Math.max(0, unreadNotifications - 1));
    await call(
      api.POST('/api/v1/notifications/{id}/read', {
        params: { path: { id: notification.id } },
      }),
    );
  }

  async function markAllRead() {
    const result = await call(api.POST('/api/v1/notifications/read-all'));
    if (!result.ok) return;
    markLocallyRead('all');
    setUnreadNotifications(0);
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-h1">Notifications</h1>
          <p className="text-body text-secondary">
            Les décisions et les informations importantes concernant votre compte. Elles vous sont
            aussi envoyées par e-mail.
          </p>
          <Link
            href="/compte/notifications/e-mails"
            className="w-fit text-small font-medium text-brand underline underline-offset-4"
          >
            Choix des e-mails
          </Link>
        </div>
        {unreadNotifications > 0 && (
          <Button variant="ghost" size="sm" onClick={() => void markAllRead()}>
            Tout marquer comme lu
          </Button>
        )}
      </div>

      {state === 'failed' && (
        <FormAlert>Impossible de charger vos notifications. Réessayez plus tard.</FormAlert>
      )}
      {state === 'loading' && <p className="text-body text-secondary">Chargement…</p>}
      {state === 'ready' && items.length === 0 && (
        <p className="text-body text-secondary">Vous n’avez aucune notification pour le moment.</p>
      )}
      {items.length > 0 && (
        <ul className="flex flex-col gap-3">
          {items.map((item) => (
            <li
              key={item.id}
              className={cx(
                'flex flex-col gap-2 rounded-lg border p-4',
                item.readAt ? 'border-default bg-surface' : 'border-brand bg-brand-subtle',
              )}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-h3">
                  {!item.readAt && <span className="sr-only">Non lue : </span>}
                  {item.title}
                </h2>
                <span className="text-small text-secondary">{formatDateTime(item.createdAt)}</span>
              </div>
              <p className="text-body">{item.body}</p>
              <div className="flex flex-wrap gap-4">
                {item.link && (
                  <Link
                    href={item.link}
                    onClick={() => void markRead(item)}
                    className="text-small font-medium text-brand underline underline-offset-4"
                  >
                    Voir
                  </Link>
                )}
                {!item.readAt && (
                  <button
                    type="button"
                    onClick={() => void markRead(item)}
                    className="rounded-sm text-small font-medium text-secondary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-focus"
                  >
                    Marquer comme lue
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {nextCursor && (
        <Button
          variant="secondary"
          size="sm"
          loading={loadingMore}
          onClick={loadMore}
          className="w-fit"
        >
          Afficher plus
        </Button>
      )}
    </div>
  );
}
