'use client';

import Link from 'next/link';
import { type FormEvent, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { TextField } from '@/components/ui/text-field';
import {
  adminInvitationPath,
  type CreatedInvitation,
  type Invitation,
  invitationExpiry,
  invitationLink,
} from '@/lib/admin';
import { api, call } from '@/lib/api/client';
import { type FormErrors, toFormErrors } from '@/lib/api/errors';
import { formatDate } from '@/lib/labels';
import { InvitationStatus } from './invitation-status';

const FIELDS = ['label', 'maxUses', 'expiresAt'] as const;
const DAY_MS = 24 * 3600 * 1000;
const isoDay = (date: Date) => date.toISOString().slice(0, 10);

function CreatedCode({
  invitation,
  onClose,
}: {
  invitation: CreatedInvitation;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const link = invitationLink(window.location.origin, invitation.code);

  async function copy(what: 'code' | 'link', text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
    } catch {
      setCopied(null);
    }
  }

  return (
    <Card
      title={`Code créé : ${invitation.label}`}
      description="Copiez-le maintenant : il ne sera plus affiché. Seule son empreinte est gardée."
    >
      <p
        aria-label="Code d’invitation"
        className="w-fit rounded-md bg-subtle px-4 py-2 font-mono text-h2 tracking-wider"
      >
        {invitation.code}
      </p>
      <p className="text-small break-all text-secondary">
        Lien d’inscription : <span className="text-primary">{link}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => void copy('code', invitation.code)}>
          {copied === 'code' ? 'Code copié' : 'Copier le code'}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => void copy('link', link)}>
          {copied === 'link' ? 'Lien copié' : 'Copier le lien'}
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose}>
          J’ai noté le code
        </Button>
      </div>
    </Card>
  );
}

function CreateInvitation({ onCreated }: { onCreated: (invitation: CreatedInvitation) => void }) {
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [busy, setBusy] = useState(false);
  const today = new Date();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const expiresOn = String(data.get('expiresAt') ?? '');
    setBusy(true);
    const result = await call(
      api.POST('/api/v1/admin/invitations', {
        body: {
          label: String(data.get('label') ?? ''),
          maxUses: Number(data.get('maxUses')),
          expiresAt: expiresOn ? invitationExpiry(expiresOn) : '',
        },
      }),
    );
    setBusy(false);
    if (!result.ok) return setErrors(toFormErrors(result.error, FIELDS));
    setErrors({ fields: {} });
    form.reset();
    onCreated(result.data);
  }

  return (
    <Card
      title="Nouveau code"
      description="Pour une personne, une agence ou un groupe (par exemple « Propriétaires Cotonou »)."
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {errors.form && <FormAlert>{errors.form}</FormAlert>}
        <TextField
          label="Libellé"
          name="label"
          maxLength={80}
          placeholder="Propriétaires Cotonou"
          hint="Visible des opératrices seulement."
          required
          error={errors.fields.label}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Nombre de comptes"
            name="maxUses"
            type="number"
            inputMode="numeric"
            min={1}
            max={1000}
            defaultValue={1}
            required
            error={errors.fields.maxUses}
          />
          <TextField
            label="Valable jusqu’au"
            name="expiresAt"
            type="date"
            min={isoDay(new Date(today.getTime() + DAY_MS))}
            max={isoDay(new Date(today.getTime() + 365 * DAY_MS))}
            defaultValue={isoDay(new Date(today.getTime() + 30 * DAY_MS))}
            required
            error={errors.fields.expiresAt}
          />
        </div>
        <Button type="submit" loading={busy} className="self-start">
          Créer le code
        </Button>
      </form>
    </Card>
  );
}

// Codes d'invitation de la bêta fermée (CU-BETA-01).
export function InvitationManager() {
  const [invitations, setInvitations] = useState<Invitation[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [created, setCreated] = useState<CreatedInvitation | null>(null);

  useEffect(() => {
    void call(api.GET('/api/v1/admin/invitations')).then((result) =>
      result.ok ? setInvitations(result.data) : setFailed(true),
    );
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h2">Invitations</h1>
        <p className="text-body text-secondary">
          Pendant la bêta, un compte ne se crée qu’avec un code. Les personnes invitées par une
          agence n’en ont pas besoin.
        </p>
      </div>
      {created ? (
        <CreatedCode invitation={created} onClose={() => setCreated(null)} />
      ) : (
        <CreateInvitation
          onCreated={(invitation) => {
            setCreated(invitation);
            setInvitations((current) => [invitation, ...(current ?? [])]);
          }}
        />
      )}
      {failed && <FormAlert>Impossible de charger les codes. Réessayez plus tard.</FormAlert>}
      {invitations && (
        <Card title="Codes">
          {invitations.length === 0 ? (
            <p className="text-small text-secondary">Aucun code pour l’instant.</p>
          ) : (
            <ul className="flex flex-col">
              {invitations.map((invitation) => (
                <li
                  key={invitation.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-default py-3 first:border-t-0"
                >
                  <span className="flex flex-col">
                    <Link
                      href={adminInvitationPath(invitation.id)}
                      className="font-medium text-brand underline-offset-4 hover:underline"
                    >
                      {invitation.label}
                    </Link>
                    <span className="text-caption text-secondary">
                      …{invitation.hint} · {invitation.usedCount} sur {invitation.maxUses} ·
                      jusqu’au {formatDate(invitation.expiresAt)}
                    </span>
                  </span>
                  <InvitationStatus status={invitation.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
