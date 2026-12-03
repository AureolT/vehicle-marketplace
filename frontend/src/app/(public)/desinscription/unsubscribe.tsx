'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { api, call } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

type State = components['schemas']['UnsubscribeState'];

// Désinscription en un clic depuis le lien d'un e-mail (CU-NOT-01, variante A) : le jeton signé tient
// lieu de session, pour ce compte et cette famille seulement. Ouvrir la page coupe la famille ; un
// bouton la rétablit.
export function Unsubscribe() {
  const token = useSearchParams().get('jeton') ?? '';
  const [state, setState] = useState<State | null>(null);
  const [invalid, setInvalid] = useState(token === '');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    void call(
      api.POST('/api/v1/email-preferences/unsubscribe', { body: { token, enabled: false } }),
    ).then((result) => (result.ok ? setState(result.data) : setInvalid(true)));
  }, [token]);

  async function change(enabled: boolean) {
    setBusy(true);
    const result = await call(
      api.POST('/api/v1/email-preferences/unsubscribe', { body: { token, enabled } }),
    );
    setBusy(false);
    if (result.ok) setState(result.data);
    else setInvalid(true);
  }

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
      <h1 className="text-h1">E-mails de Dohoun</h1>
      {invalid ? (
        <FormAlert>
          Lien invalide. Changez vos choix d’e-mails depuis votre compte :{' '}
          <Link href="/compte/notifications/e-mails">Choix des e-mails</Link>.
        </FormAlert>
      ) : !state ? (
        <p className="text-body text-secondary">Désinscription en cours…</p>
      ) : state.enabled ? (
        <>
          <FormAlert tone="success">
            Vous recevez de nouveau les e-mails « {state.label} ».
          </FormAlert>
          <Button
            variant="secondary"
            className="w-fit"
            disabled={busy}
            onClick={() => void change(false)}
          >
            Ne plus les recevoir
          </Button>
        </>
      ) : (
        <>
          <FormAlert tone="success">
            C’est fait : vous ne recevrez plus les e-mails « {state.label} ». Les notifications
            restent dans votre espace, et les e-mails importants (réservations, paiements, sécurité)
            continuent d’arriver.
          </FormAlert>
          <Button
            variant="secondary"
            className="w-fit"
            disabled={busy}
            onClick={() => void change(true)}
          >
            Les recevoir de nouveau
          </Button>
        </>
      )}
      <Link
        href="/compte/notifications/e-mails"
        className="w-fit text-small font-medium text-brand underline underline-offset-4"
      >
        Tous mes choix d’e-mails
      </Link>
    </div>
  );
}
