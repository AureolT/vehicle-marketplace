'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { useToast } from './toast';

// Messages déclenchés par une redirection de l'API (ex. retour de Google), qui ne passe pas par le site.
const messages: Record<string, string> = {
  'connexion-google': 'Vous êtes connecté avec Google.',
  'bienvenue-google': 'Bienvenue sur Dohoun ! Votre compte est créé avec Google.',
};

export function FlashFromUrl() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const key = params.get('notification');

  useEffect(() => {
    if (!key) return;
    const message = messages[key];
    if (message) toast(message);
    const rest = new URLSearchParams(params);
    rest.delete('notification');
    const query = rest.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [key, params, pathname, router, toast]);

  return null;
}
