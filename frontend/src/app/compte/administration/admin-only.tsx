'use client';

import type { ReactNode } from 'react';
import { FormAlert } from '@/components/ui/form-alert';
import { useCurrentUser } from '@/lib/current-user';

export function AdminOnly({ children }: { children: ReactNode }) {
  const { user } = useCurrentUser();
  if (!user.roles.includes('ADMIN')) {
    return <FormAlert>Cette page est réservée aux administrateurs.</FormAlert>;
  }
  return children;
}
