'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { RoleBadges } from '@/components/ui/role-badges';
import { useToast } from '@/components/ui/toast';
import { VerifiedBadge } from '@/components/ui/verified-badge';
import { VerificationStatusBadge } from '@/components/verification/verification-status';
import { api, call } from '@/lib/api/client';
import { useCurrentUser } from '@/lib/current-user';
import type { MyVerification } from '@/lib/verification';
import { MyInvitations } from './agences/my-invitations';

const discreetLink = 'font-medium text-brand underline underline-offset-4';

export function AccountOverview() {
  const router = useRouter();
  const toast = useToast();
  const { user, agencies, setAgencies } = useCurrentUser();
  const [loggingOut, setLoggingOut] = useState(false);
  const [verification, setVerification] = useState<MyVerification | null>(null);

  useEffect(() => {
    void call(api.GET('/api/v1/verification/me')).then((result) => {
      if (result.ok) setVerification(result.data);
    });
  }, []);

  async function logout() {
    setLoggingOut(true);
    await call(api.POST('/api/v1/auth/logout'));
    toast('Vous êtes déconnecté. À bientôt !', 'info');
    router.push('/');
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-h1">Bonjour {user.firstName}</h1>
        <RoleBadges user={user} agencies={agencies} />
      </div>

      <MyInvitations
        hideWhenEmpty
        onAccepted={(agency) => setAgencies((current) => [...current, agency])}
      />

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
            {user.phone ? (
              <>
                {user.phone} <VerifiedBadge verified={user.phoneVerified} />
              </>
            ) : (
              <span className="text-secondary">Aucun numéro</span>
            )}
            {!user.phoneVerified && (
              <Link href="/compte/profil#telephone" className={discreetLink}>
                {user.phone ? 'Vérifier mon numéro' : 'Ajouter mon numéro'}
              </Link>
            )}
          </dd>
        </div>
        {verification && (
          <>
            <div>
              <dt className="text-caption text-secondary">Pièce d’identité</dt>
              <dd className="text-body">
                <VerificationStatusBadge status={verification.identity.status} />
              </dd>
            </div>
            <div>
              <dt className="text-caption text-secondary">Permis de conduire</dt>
              <dd className="flex flex-wrap items-center gap-2 text-body">
                <VerificationStatusBadge status={verification.driverLicense.status} />
                <Link href="/compte/verification" className={discreetLink}>
                  {verification.identity.status === 'VERIFIED' &&
                  verification.driverLicense.status === 'VERIFIED'
                    ? 'Voir mes vérifications'
                    : 'Faire vérifier mes pièces'}
                </Link>
              </dd>
            </div>
          </>
        )}
        <div className="sm:col-span-2">
          <dt className="text-caption text-secondary">E-mail</dt>
          <dd className="flex flex-wrap items-center gap-2 text-body">
            <span className="break-all">{user.email}</span>{' '}
            <VerifiedBadge verified={user.emailVerified} />
          </dd>
        </div>
      </dl>

      <p className="text-small text-secondary">
        Vous avez un véhicule ?{' '}
        {user.roles.includes('OWNER') ? (
          'Vous êtes propriétaire : la publication de véhicules arrive bientôt.'
        ) : (
          <Link href="/compte/profil#proprietaire" className={discreetLink}>
            Mettre mon véhicule en location
          </Link>
        )}
        {' · '}
        Vous représentez une agence ?{' '}
        <Link href="/compte/agences/nouvelle" className={discreetLink}>
          Créer une agence
        </Link>
      </p>

      <Button variant="ghost" onClick={() => void logout()} loading={loggingOut} className="w-fit">
        Se déconnecter
      </Button>
    </div>
  );
}
