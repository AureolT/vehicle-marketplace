import type { Metadata } from 'next';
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
    </div>
  );
}
