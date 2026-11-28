'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { toFormErrors } from '@/lib/api/errors';
import { useCurrentUser } from '@/lib/current-user';

export function OwnerCard() {
  const { user, setUser } = useCurrentUser();
  const toast = useToast();
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const isOwner = user.roles.includes('OWNER');

  async function becomeOwner() {
    setBusy(true);
    const result = await call(api.POST('/api/v1/users/me/roles/owner'));
    setBusy(false);
    if (result.ok) {
      setUser(result.data);
      toast('Vous êtes maintenant propriétaire. Bienvenue parmi les loueurs Dohoun !');
    } else setError(toFormErrors(result.error).form);
  }

  return (
    <Card
      id="proprietaire"
      title="Mettre mon véhicule en location"
      description={
        isOwner
          ? 'Vous pouvez proposer vos véhicules à la location. La publication demandera la vérification de votre identité.'
          : 'Proposez vos véhicules à la location, en plus de louer ceux des autres.'
      }
    >
      {error && <FormAlert>{error}</FormAlert>}
      {isOwner ? (
        <FormAlert tone="success">Vous êtes propriétaire.</FormAlert>
      ) : !user.phoneVerified ? (
        <p className="text-small text-secondary">
          Les locataires doivent pouvoir vous joindre : vérifiez d’abord votre numéro de mobile{' '}
          <a href="#telephone" className="font-medium text-brand underline underline-offset-4">
            dans l’encart Téléphone
          </a>
          .
        </p>
      ) : (
        <Button
          variant="accent"
          className="w-fit"
          onClick={() => void becomeOwner()}
          loading={busy}
        >
          Devenir propriétaire
        </Button>
      )}
    </Card>
  );
}
