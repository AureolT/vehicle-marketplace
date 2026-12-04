'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { CodeField } from '@/components/auth/auth-fields';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { PasswordField } from '@/components/ui/password-field';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { apiMessage, type FormErrors, toFormErrors } from '@/lib/api/errors';
import { formatDate, formatDateTime } from '@/lib/labels';
import {
  type DataExport,
  ERASED,
  formatSize,
  KEPT,
  type PersonalDataStatus,
} from '@/lib/personal-data';

function ExportCard({
  latest,
  onRequested,
}: {
  latest: DataExport | null;
  onRequested: (latest: DataExport) => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<'request' | 'download' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function request() {
    setBusy('request');
    setError(null);
    const result = await call(api.POST('/api/v1/users/me/data/exports'));
    setBusy(null);
    if (!result.ok) return setError(apiMessage(result.error));
    onRequested(result.data);
    toast('Copie demandée : vous recevrez un e-mail quand elle sera prête.');
  }

  async function download(id: string) {
    setBusy('download');
    setError(null);
    const result = await call(
      api.GET('/api/v1/users/me/data/exports/{id}/link', { params: { path: { id } } }),
    );
    setBusy(null);
    if (!result.ok) return setError(apiMessage(result.error));
    window.location.assign(result.data.url);
  }

  const ready = latest?.status === 'READY' ? latest : null;
  const pending = latest?.status === 'PENDING';

  return (
    <Card
      title="Copie de mes données"
      description="Une archive ZIP avec vos informations (profil, vérifications, véhicules, réservations, paiements, avis, litiges, notifications), vos fichiers et vos contrats en PDF. Elle reste téléchargeable 7 jours."
    >
      {error && <FormAlert>{error}</FormAlert>}
      {pending && (
        <FormAlert tone="info">
          Copie en préparation depuis le {formatDateTime(latest.createdAt)}. Vous recevrez un e-mail
          et une notification quand elle sera prête.
        </FormAlert>
      )}
      {latest?.status === 'FAILED' && (
        <FormAlert>
          La préparation de votre dernière copie a échoué. Demandez-en une nouvelle.
        </FormAlert>
      )}
      {ready && (
        <div className="flex flex-col gap-2">
          <p className="text-small text-secondary">
            Copie prête le {formatDateTime(ready.readyAt!)}
            {ready.size ? `, ${formatSize(ready.size)}` : ''}. Disponible jusqu’au{' '}
            {formatDate(ready.expiresAt!)}.
          </p>
          <Button
            className="self-start"
            loading={busy === 'download'}
            onClick={() => void download(ready.id)}
          >
            Télécharger ma copie
          </Button>
        </div>
      )}
      {!pending && (
        <Button
          variant={ready ? 'secondary' : 'primary'}
          className="self-start"
          loading={busy === 'request'}
          onClick={() => void request()}
        >
          {ready ? 'Demander une nouvelle copie' : 'Demander une copie de mes données'}
        </Button>
      )}
    </Card>
  );
}

function DeletionCard({ deletion }: { deletion: PersonalDataStatus['deletion'] }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [codeSent, setCodeSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const byPassword = deletion.confirmation === 'PASSWORD';

  async function sendCode() {
    setBusy(true);
    setErrors({ fields: {} });
    const result = await call(api.POST('/api/v1/users/me/data/deletion/request-code'));
    setBusy(false);
    if (!result.ok) return setErrors(toFormErrors(result.error));
    setCodeSent(result.data.message);
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = byPassword
      ? { password: String(form.get('password') ?? '') }
      : { code: String(form.get('code') ?? '') };
    setBusy(true);
    const result = await call(api.POST('/api/v1/users/me/data/deletion', { body }));
    if (!result.ok) {
      setBusy(false);
      return setErrors(toFormErrors(result.error, ['password', 'code']));
    }
    // La session est fermée par l'API : retour à l'accueil, comme après une déconnexion.
    toast(
      'Votre compte est supprimé. Vos données personnelles seront effacées sous 30 jours.',
      'info',
    );
    router.push('/');
  }

  return (
    <Card
      title="Supprimer mon compte"
      description={`La connexion devient impossible aussitôt. Vos données personnelles sont effacées ${deletion.erasureDays} jours plus tard ; d’ici là, écrivez-nous si vous changez d’avis.`}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <h3 className="text-small font-semibold">Effacé</h3>
          <ul className="list-disc pl-5 text-small text-secondary">
            {ERASED.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-1">
          <h3 className="text-small font-semibold">Gardé (obligations comptables)</h3>
          <ul className="list-disc pl-5 text-small text-secondary">
            {KEPT.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </div>
      {!deletion.allowed ? (
        <div className="flex flex-col gap-1 rounded-md bg-subtle p-4">
          <p className="text-small font-medium">Votre compte ne peut pas encore être supprimé :</p>
          <ul className="list-disc pl-5 text-small text-secondary">
            {deletion.blockers.map((blocker) => (
              <li key={blocker.code}>{blocker.message}</li>
            ))}
          </ul>
        </div>
      ) : !open ? (
        <Button variant="secondary" className="self-start" onClick={() => setOpen(true)}>
          Supprimer mon compte
        </Button>
      ) : (
        <form onSubmit={confirm} noValidate className="flex flex-col gap-4">
          {errors.form && <FormAlert>{errors.form}</FormAlert>}
          {byPassword ? (
            <PasswordField
              label="Mot de passe"
              name="password"
              autoComplete="current-password"
              hint="Pour confirmer que c’est bien vous."
              required
              error={errors.fields.password}
            />
          ) : codeSent ? (
            <>
              <FormAlert tone="info">{codeSent}</FormAlert>
              <CodeField label="Code reçu par e-mail" error={errors.fields.code} />
            </>
          ) : (
            <Button
              variant="secondary"
              className="self-start"
              loading={busy}
              onClick={() => void sendCode()}
            >
              Recevoir un code par e-mail
            </Button>
          )}
          {(byPassword || codeSent) && (
            <div className="flex flex-wrap gap-2">
              <Button type="submit" loading={busy}>
                Supprimer définitivement mon compte
              </Button>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Annuler
              </Button>
            </div>
          )}
        </form>
      )}
    </Card>
  );
}

// « Mes données » (CU-DON-01) : copie des données et suppression du compte.
export function PersonalData() {
  const [status, setStatus] = useState<PersonalDataStatus | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    void call(api.GET('/api/v1/users/me/data')).then((result) =>
      result.ok ? setStatus(result.data) : setFailed(true),
    );
  }, []);
  useEffect(load, [load]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link
          href="/compte/profil"
          className="w-fit text-small font-medium text-brand underline underline-offset-4"
        >
          Profil
        </Link>
        <h1 className="text-h1">Mes données</h1>
        <p className="text-body text-secondary">
          Obtenez une copie de ce que Dohoun conserve sur vous, ou supprimez votre compte. Le détail
          est dans la{' '}
          <Link
            href="/confidentialite"
            className="font-medium text-brand underline underline-offset-4"
          >
            politique de confidentialité
          </Link>
          .
        </p>
      </div>
      {failed && <FormAlert>Impossible de charger vos données. Réessayez plus tard.</FormAlert>}
      {status && (
        <>
          <ExportCard
            latest={status.latestExport}
            onRequested={(latest) => setStatus({ ...status, latestExport: latest })}
          />
          <DeletionCard deletion={status.deletion} />
        </>
      )}
      {!status && !failed && <p className="text-body text-secondary">Chargement…</p>}
    </div>
  );
}
