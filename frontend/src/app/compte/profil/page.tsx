import type { Metadata } from 'next';
import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { PERSONAL_DATA_PATH } from '@/lib/personal-data';
import { EmailChange } from './email-change';
import { OwnerCard } from './owner-card';
import { PasswordForm } from './password-form';
import { PhoneCard } from './phone-card';
import { ProfileForm } from './profile-form';

export const metadata: Metadata = { title: 'Profil' };

export default function ProfilePage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-h1">Profil</h1>
      <ProfileForm />
      <EmailChange />
      <PhoneCard />
      <PasswordForm />
      <OwnerCard />
      <Card
        title="Mes données"
        description="Copie de ce que Dohoun conserve sur vous, ou suppression de votre compte."
      >
        <Link
          href={PERSONAL_DATA_PATH}
          className="w-fit text-small font-medium text-brand underline underline-offset-4"
        >
          Gérer mes données
        </Link>
      </Card>
      <p className="text-small text-secondary">
        Vous représentez une agence de location ?{' '}
        <Link
          href="/compte/agences/nouvelle"
          className="font-medium text-brand underline underline-offset-4"
        >
          Créer une agence
        </Link>
      </p>
    </div>
  );
}
