'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button, buttonClasses } from '@/components/ui/button';
import { VerifiedBadge } from '@/components/ui/verified-badge';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { useCurrentUser } from '@/lib/current-user';
import { roleLabels } from '@/lib/labels';
import { PhoneVerification } from './phone-verification';

export function AccountOverview() {
  const router = useRouter();
  const toast = useToast();
  const { user, setUser } = useCurrentUser();
  const [loggingOut, setLoggingOut] = useState(false);

  async function logout() {
    setLoggingOut(true);
    await call(api.POST('/api/v1/auth/logout'));
    toast('Vous êtes déconnecté. À bientôt !', 'info');
    router.push('/');
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Bonjour {user.firstName}</h1>
        <p className="text-body text-secondary">Votre espace Dohoun.</p>
      </div>

      {!user.phoneVerified && <PhoneVerification phone={user.phone} onVerified={setUser} />}

      <dl className="grid gap-4 rounded-lg border border-default bg-surface p-5 sm:grid-cols-2">
        <div>
          <dt className="text-caption text-secondary">Nom</dt>
          <dd className="text-body">
            {user.firstName} {user.lastName}
          </dd>
        </div>
        <div>
          <dt className="text-caption text-secondary">Téléphone</dt>
          <dd className="flex flex-wrap items-center gap-2 text-body">
            {user.phone} <VerifiedBadge verified={user.phoneVerified} />
          </dd>
        </div>
        <div>
          <dt className="text-caption text-secondary">E-mail</dt>
          <dd className="flex flex-wrap items-center gap-2 text-body">
            <span className="break-all">{user.email}</span>{' '}
            <VerifiedBadge verified={user.emailVerified} />
          </dd>
        </div>
        <div>
          <dt className="text-caption text-secondary">Rôles</dt>
          <dd className="text-body">{user.roles.map((role) => roleLabels[role]).join(', ')}</dd>
        </div>
      </dl>

      <div className="flex flex-wrap gap-3">
        <Link href="/compte/profil" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
          Modifier mon profil
        </Link>
        <Link
          href="/compte/agences"
          className={buttonClasses({ variant: 'secondary', size: 'sm' })}
        >
          Mes agences
        </Link>
      </div>

      <Button variant="ghost" onClick={() => void logout()} loading={loggingOut} className="w-fit">
        Se déconnecter
      </Button>
    </div>
  );
}
