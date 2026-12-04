import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { loadBetaStatus } from '@/lib/api/server';
import { SignupForm } from './signup-form';

export const metadata: Metadata = { title: 'Créer un compte' };

// L'état de la bêta est lu à chaque requête : le champ du code suit BETA_INVITE_ONLY sans recompiler.
async function SignupWithBeta() {
  await connection();
  return <SignupForm beta={await loadBetaStatus()} />;
}

export default function SignupPage() {
  return (
    <Suspense>
      <SignupWithBeta />
    </Suspense>
  );
}
