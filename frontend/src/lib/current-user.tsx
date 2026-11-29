'use client';

import { usePathname, useRouter } from 'next/navigation';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { FormAlert } from '@/components/ui/form-alert';
import { type Agency, api, call, type UserProfile } from '@/lib/api/client';

interface CurrentUser {
  user: UserProfile;
  setUser: (user: UserProfile) => void;
  agencies: Agency[];
  setAgencies: (update: (agencies: Agency[]) => Agency[]) => void;
  unreadNotifications: number;
  setUnreadNotifications: (count: number) => void;
}

const CurrentUserContext = createContext<CurrentUser | null>(null);

export function CurrentUserProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void Promise.all([
      call(api.GET('/api/v1/auth/me')),
      call(api.GET('/api/v1/agencies/mine')),
      call(api.GET('/api/v1/notifications', { params: { query: { limit: 1 } } })),
    ]).then(([me, mine, notifications]) => {
      if (me.ok) {
        setAgencies(mine.ok ? mine.data : []);
        setUnreadNotifications(notifications.ok ? notifications.data.unreadCount : 0);
        setUser(me.data);
      } else if ((me.error as { statusCode?: number } | undefined)?.statusCode === 401) {
        router.replace(`/connexion?suite=${encodeURIComponent(pathname)}`);
      } else setFailed(true);
    });
    // Chargé une seule fois pour tout l'espace compte, pas à chaque changement de page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (failed) {
    return <FormAlert>Impossible de charger votre compte. Réessayez plus tard.</FormAlert>;
  }
  if (!user) return <p className="text-body text-secondary">Chargement…</p>;
  return (
    <CurrentUserContext.Provider
      value={{
        user,
        setUser,
        agencies,
        setAgencies,
        unreadNotifications,
        setUnreadNotifications,
      }}
    >
      {children}
    </CurrentUserContext.Provider>
  );
}

export function useCurrentUser(): CurrentUser {
  const context = useContext(CurrentUserContext);
  if (!context) throw new Error('useCurrentUser doit être utilisé dans CurrentUserProvider');
  return context;
}
