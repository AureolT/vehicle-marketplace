'use client';

import { useRouter } from 'next/navigation';
import { CreateAgencyForm } from '../create-agency-form';

export function NewAgency() {
  const router = useRouter();
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Créer une agence</h1>
        <p className="text-body text-secondary">
          Une agence regroupe plusieurs véhicules et les personnes qui les gèrent.
        </p>
      </div>
      <CreateAgencyForm onCancel={() => router.push('/compte')} />
    </div>
  );
}
