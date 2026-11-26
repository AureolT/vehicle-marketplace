'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { api, call, type UserProfile } from '@/lib/api/client';
import { PhoneVerification } from './phone-verification';

const roleLabels: Record<UserProfile['roles'][number], string> = {
  RENTER: 'Locataire',
  OWNER: 'Propriétaire',
  ADMIN: 'Administrateur',
};

function Status({ verified }: { verified: boolean }) {
  return verified ? (
    <span className="rounded-sm bg-success-subtle px-2 py-0.5 text-caption text-success">
      Vérifié
    </span>
  ) : (
    <span className="rounded-sm bg-subtle px-2 py-0.5 text-caption text-secondary">
      Non vérifié
    </span>
  );
}

export function AccountOverview() {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [failed, setFailed] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    void call(api.GET('/api/v1/auth/me')).then((result) => {
      if (result.ok) setUser(result.data);
      else if ((result.error as { statusCode?: number } | undefined)?.statusCode === 401) {
        router.replace('/connexion?suite=/compte');
      } else setFailed(true);
    });
  }, [router]);

  async function logout() {
    setLoggingOut(true);
    await call(api.POST('/api/v1/auth/logout'));
    router.push('/');
  }

  if (failed)
    return <FormAlert>Impossible de charger votre compte. Réessayez plus tard.</FormAlert>;
  if (!user) return <p className="text-body text-secondary">Chargement…</p>;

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
            {user.phone} <Status verified={user.phoneVerified} />
          </dd>
        </div>
        <div>
          <dt className="text-caption text-secondary">E-mail</dt>
          <dd className="flex flex-wrap items-center gap-2 text-body">
            <span className="break-all">{user.email}</span> <Status verified={user.emailVerified} />
          </dd>
        </div>
        <div>
          <dt className="text-caption text-secondary">Rôles</dt>
          <dd className="text-body">{user.roles.map((role) => roleLabels[role]).join(', ')}</dd>
        </div>
      </dl>

      <Button
        variant="secondary"
        onClick={() => void logout()}
        loading={loggingOut}
        className="w-fit"
      >
        Se déconnecter
      </Button>
    </div>
  );
}
