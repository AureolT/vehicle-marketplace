'use client';

import { type FormEvent, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { TrustNote } from '@/components/ui/icon';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { apiMessage, toFormErrors } from '@/lib/api/errors';
import { formatDeadline } from '@/lib/bookings';
import { formatDateTime } from '@/lib/labels';
import type { InspectionSlug, InspectionState } from '@/lib/inspections';
import { formatFcfa } from '@/lib/vehicles';

const textareaClasses =
  'rounded-md border border-strong bg-surface px-3 py-2 text-body text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus';

function Comment({
  label,
  value,
  onChange,
  error,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  required?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-small font-medium">
        {label}
        {!required && ' (facultatif)'}
      </label>
      <textarea
        id={id}
        rows={3}
        maxLength={500}
        value={value}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => onChange(event.target.value)}
        className={textareaClasses}
      />
      {error && (
        <p id={`${id}-error`} className="text-small text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

// Loueur ou chauffeur, état des lieux envoyé : le locataire signe dans son compte, ou ici avec le code
// reçu par SMS sur son numéro vérifié. L'état des lieux peut aussi être rouvert pour le corriger.
export function OwnerSignaturePanel({
  bookingId,
  kind,
  state,
  onChange,
  acceptLabel = 'Valider la signature',
}: {
  bookingId: string;
  kind: InspectionSlug;
  state: InspectionState;
  onChange: (state: InspectionState) => void;
  acceptLabel?: string;
}) {
  const toast = useToast();
  const path = { params: { path: { id: bookingId, kind } } };
  const inspection = state.inspection!;
  const [codeSent, setCodeSent] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'code' | 'sign' | 'reopen' | null>(null);

  async function sendCode() {
    setBusy('code');
    setError(null);
    const result = await call(
      api.POST('/api/v1/bookings/{id}/inspections/{kind}/signature-code', path),
    );
    setBusy(null);
    if (!result.ok) return setError(apiMessage(result.error));
    setCodeSent(result.data.message);
  }

  async function sign(event: FormEvent) {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) return setCodeError('Le code reçu par SMS a 6 chiffres.');
    setBusy('sign');
    setCodeError(undefined);
    setError(null);
    const result = await call(
      api.POST('/api/v1/bookings/{id}/inspections/{kind}/sign', {
        ...path,
        body: { version: inspection.version, code },
      }),
    );
    setBusy(null);
    if (!result.ok) {
      const errors = toFormErrors(result.error, ['code']);
      if (errors.fields.code) return setCodeError(errors.fields.code);
      return setError(errors.form ?? null);
    }
    toast(
      kind === 'departure'
        ? 'Signé : la location a commencé.'
        : 'Signé : la location est terminée.',
    );
    onChange(result.data);
  }

  async function reopen() {
    setBusy('reopen');
    setError(null);
    const result = await call(api.POST('/api/v1/bookings/{id}/inspections/{kind}/reopen', path));
    setBusy(null);
    if (!result.ok) return setError(apiMessage(result.error));
    toast('État des lieux rouvert : le locataire est prévenu.', 'info');
    onChange(result.data);
  }

  return (
    <Card
      title="En attente de la signature du locataire"
      description={`Envoyé le ${formatDateTime(inspection.submittedAt!)}${inspection.submittedBy ? ` par ${inspection.submittedBy}` : ''}. Le locataire peut signer depuis son compte, ou ici, sur ce téléphone, avec le code qu’il reçoit par SMS.`}
    >
      {error && <FormAlert>{error}</FormAlert>}
      {state.signable &&
        (state.renterPhone ? (
          codeSent ? (
            <form onSubmit={sign} noValidate className="flex flex-col gap-3">
              <p className="text-small text-secondary">{codeSent}</p>
              <TextField
                label="Code reçu par le locataire"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                error={codeError}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
                className="max-w-48"
              />
              <div className="flex flex-col gap-3 sm:flex-row">
                <Button type="submit" loading={busy === 'sign'} disabled={busy !== null}>
                  {acceptLabel}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => void sendCode()}
                  loading={busy === 'code'}
                  disabled={busy !== null}
                >
                  Renvoyer un code
                </Button>
              </div>
            </form>
          ) : (
            <Button
              className="w-fit"
              onClick={() => void sendCode()}
              loading={busy === 'code'}
              disabled={busy !== null}
            >
              Faire signer avec un code envoyé au {state.renterPhone}
            </Button>
          )
        ) : (
          <p className="text-small text-secondary">
            Le locataire n’a pas de numéro vérifié : il doit signer depuis son compte.
          </p>
        ))}
      <Button
        variant="secondary"
        className="w-fit"
        onClick={() => void reopen()}
        loading={busy === 'reopen'}
        disabled={busy !== null}
      >
        Rouvrir pour corriger
      </Button>
    </Card>
  );
}

// Locataire, départ : il signe ce qu'il a vérifié, ou signale une différence qui renvoie l'état des
// lieux au loueur.
export function RenterDeparturePanel({
  bookingId,
  state,
  onChange,
}: {
  bookingId: string;
  state: InspectionState;
  onChange: (state: InspectionState) => void;
}) {
  const toast = useToast();
  const path = { params: { path: { id: bookingId, kind: 'departure' as const } } };
  const inspection = state.inspection!;
  const [mode, setMode] = useState<'sign' | 'difference'>('sign');
  const [comment, setComment] = useState('');
  const [commentError, setCommentError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = comment.trim();
    if (mode === 'difference' && text.length < 3) {
      return setCommentError('Décrivez la différence (au moins 3 caractères).');
    }
    setBusy(true);
    setCommentError(undefined);
    setError(null);
    const body = { version: inspection.version };
    const result = await call(
      mode === 'sign'
        ? api.POST('/api/v1/bookings/{id}/inspections/{kind}/sign', { ...path, body })
        : api.POST('/api/v1/bookings/{id}/inspections/{kind}/difference', {
            ...path,
            body: { version: inspection.version, comment: text },
          }),
    );
    setBusy(false);
    if (!result.ok) {
      const errors = toFormErrors(result.error, ['comment']);
      if (errors.fields.comment) return setCommentError(errors.fields.comment);
      return setError(errors.form ?? null);
    }
    toast(
      mode === 'sign'
        ? 'État des lieux signé : bonne route !'
        : 'Différence signalée : le loueur va corriger l’état des lieux.',
      mode === 'sign' ? 'success' : 'info',
    );
    onChange(result.data);
  }

  return (
    <div className="flex flex-col gap-4">
      <TrustNote>
        En signant, vous confirmez que les photos et relevés correspondent au véhicule remis. Ils
        serviront de référence au retour. Votre signature démarre la location et déclenche le
        versement au loueur.
      </TrustNote>
      {error && <FormAlert>{error}</FormAlert>}
      <form onSubmit={send} noValidate className="flex flex-col gap-3">
        {mode === 'difference' && (
          <Comment
            label="Ce qui ne correspond pas"
            value={comment}
            required
            error={commentError}
            onChange={setComment}
          />
        )}
        <Button type="submit" fullWidth loading={busy}>
          {mode === 'sign' ? 'Je confirme et je signe' : 'Envoyer au loueur'}
        </Button>
        <Button
          variant="secondary"
          fullWidth
          onClick={() => {
            setMode(mode === 'sign' ? 'difference' : 'sign');
            setCommentError(undefined);
          }}
          disabled={busy}
        >
          {mode === 'sign' ? 'Signaler une différence' : 'Retour'}
        </Button>
        <p className="text-center text-caption text-secondary">
          Pas de connexion ? Le loueur peut vous faire signer sur son téléphone avec un code reçu
          par SMS.
        </p>
      </form>
    </div>
  );
}

// Locataire, retour : il accepte (avec ou sans retenue), ou conteste la retenue avec une explication.
export function RenterReturnPanel({
  bookingId,
  state,
  onChange,
}: {
  bookingId: string;
  state: InspectionState;
  onChange: (state: InspectionState) => void;
}) {
  const toast = useToast();
  const path = { params: { path: { id: bookingId, kind: 'return' as const } } };
  const inspection = state.inspection!;
  const retained = inspection.retention?.amount ?? 0;
  const [contesting, setContesting] = useState(false);
  const [comment, setComment] = useState('');
  const [commentError, setCommentError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = comment.trim();
    if (contesting && text.length < 3) {
      return setCommentError('Expliquez pourquoi vous contestez (au moins 3 caractères).');
    }
    setBusy(true);
    setCommentError(undefined);
    setError(null);
    const result = await call(
      contesting
        ? api.POST('/api/v1/bookings/{id}/inspections/{kind}/contest', {
            ...path,
            body: { version: inspection.version, comment: text },
          })
        : api.POST('/api/v1/bookings/{id}/inspections/{kind}/sign', {
            ...path,
            body: { version: inspection.version },
          }),
    );
    setBusy(false);
    if (!result.ok) {
      const errors = toFormErrors(result.error, ['comment']);
      if (errors.fields.comment) return setCommentError(errors.fields.comment);
      return setError(errors.form ?? null);
    }
    toast(
      contesting
        ? 'Contestation enregistrée : la part non contestée de votre caution vous est rendue.'
        : 'Location terminée : votre caution vous est rendue.',
      contesting ? 'info' : 'success',
    );
    onChange(result.data);
  }

  return (
    <div className="flex flex-col gap-3">
      {inspection.respondBy && (
        <p className="text-small text-secondary">
          Répondez avant le {formatDeadline(inspection.respondBy)} : sans réponse, l’état des lieux
          sera accepté{retained > 0 ? ', avec la retenue' : ''}.
        </p>
      )}
      {error && <FormAlert>{error}</FormAlert>}
      <form onSubmit={send} noValidate className="flex flex-col gap-3">
        {contesting && (
          <Comment
            label="Pourquoi contestez-vous la retenue ?"
            value={comment}
            required
            error={commentError}
            onChange={setComment}
          />
        )}
        <Button type="submit" fullWidth loading={busy}>
          {contesting ? 'Envoyer ma contestation' : 'J’accepte et je signe'}
        </Button>
        {state.contestable && (
          <Button
            variant="secondary"
            fullWidth
            onClick={() => {
              setContesting(!contesting);
              setCommentError(undefined);
            }}
            disabled={busy}
          >
            {contesting ? 'Retour' : 'Je conteste la retenue'}
          </Button>
        )}
        {retained > 0 && (
          <p className="text-center text-caption text-secondary">
            Si vous contestez, {formatFcfa(inspection.depositAmount - retained)} vous sont rendus
            tout de suite ; les {formatFcfa(retained)} restent bloqués jusqu’à la décision de
            Dohoun.
          </p>
        )}
      </form>
    </div>
  );
}
