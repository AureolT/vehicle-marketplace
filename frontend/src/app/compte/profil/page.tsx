import type { Metadata } from 'next';
import Link from 'next/link';
import { OwnerCard } from './owner-card';
import { PasswordForm } from './password-form';
import { ProfileForm } from './profile-form';

export const metadata: Metadata = { title: 'Profil' };

export default function ProfilePage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-h1">Profil</h1>
      <ProfileForm />
      <PasswordForm />
      <OwnerCard />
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
