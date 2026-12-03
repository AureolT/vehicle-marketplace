import type { Metadata } from 'next';
import { Suspense } from 'react';
import { loadProfile, PublicProfileView } from '@/components/reviews/public-profile';

export async function generateMetadata({
  params,
}: PageProps<'/proprietaires/[id]'>): Promise<Metadata> {
  const { id } = await params;
  const profile = await loadProfile('owner', id);
  if (!profile) return { title: 'Profil introuvable' };
  return {
    title: profile.displayName,
    description: `Véhicules et avis des locataires de ${profile.displayName} sur Dohoun.`,
  };
}

async function Profile({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PublicProfileView kind="owner" id={id} />;
}

export default function ProfilePage({ params }: PageProps<'/proprietaires/[id]'>) {
  return (
    <Suspense fallback={<p className="text-body text-secondary">Chargement du profil…</p>}>
      <Profile params={params} />
    </Suspense>
  );
}
