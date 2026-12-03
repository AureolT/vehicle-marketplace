'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { apiMessage } from '@/lib/api/errors';
import type { components } from '@/lib/api/schema';

type Preference = components['schemas']['EmailPreference'];

// Choix des e-mails (CU-NOT-01) : les rappels et les avis se coupent ; les autres familles partent
// toujours. La notification dans l'application reste enregistrée dans tous les cas.
export function EmailPreferences() {
  const toast = useToast();
  const [families, setFamilies] = useState<Preference[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    void call(api.GET('/api/v1/users/me/email-preferences')).then((result) =>
      result.ok ? setFamilies(result.data.families) : setFailed(true),
    );
  }, []);

  // La case change tout de suite ; elle revient en arrière si l'enregistrement échoue.
  async function toggle(preference: Preference, enabled: boolean) {
    const update = (value: boolean) =>
      setFamilies((current) =>
        (current ?? []).map((family) =>
          family.family === preference.family ? { ...family, enabled: value } : family,
        ),
      );
    update(enabled);
    setSaving(preference.family);
    setError(null);
    const result = await call(
      api.PUT('/api/v1/users/me/email-preferences/{family}', {
        params: { path: { family: preference.family } },
        body: { enabled },
      }),
    );
    setSaving(null);
    if (!result.ok) {
      update(!enabled);
      setError(apiMessage(result.error));
      return;
    }
    setFamilies(result.data.families);
    toast(
      enabled
        ? `Les e-mails « ${preference.label} » vous seront de nouveau envoyés.`
        : `Vous ne recevrez plus les e-mails « ${preference.label} ».`,
    );
  }

  if (failed) {
    return <FormAlert>Impossible de charger vos choix d’e-mails. Réessayez plus tard.</FormAlert>;
  }
  if (!families) return <p className="text-body text-secondary">Chargement…</p>;

  const optional = families.filter((family) => family.optional);
  const always = families.filter((family) => !family.optional);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link
          href="/compte/notifications"
          className="w-fit text-small font-medium text-brand underline underline-offset-4"
        >
          Notifications
        </Link>
        <h1 className="text-h1">Choix des e-mails</h1>
        <p className="text-body text-secondary">
          Les notifications restent toujours dans votre espace. Ici, vous choisissez ce qui vous est
          aussi envoyé par e-mail. Aucun rappel n’est envoyé par SMS.
        </p>
      </div>
      {error && <FormAlert>{error}</FormAlert>}
      <Card title="E-mails facultatifs">
        <ul className="flex flex-col gap-4">
          {optional.map((preference) => (
            <li key={preference.family}>
              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={preference.enabled}
                  disabled={saving === preference.family}
                  onChange={(event) => void toggle(preference, event.target.checked)}
                  className="mt-1 size-4 accent-[var(--color-bg-brand)]"
                />
                <span className="flex flex-col">
                  <span className="text-body font-medium">{preference.label}</span>
                  <span className="text-small text-secondary">{preference.description}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </Card>
      <Card
        title="Toujours envoyés"
        description="Ces e-mails concernent votre argent, la sécurité de votre compte ou une décision sur une réservation : ils ne se coupent pas."
      >
        <ul className="flex flex-col gap-3">
          {always.map((preference) => (
            <li key={preference.family} className="flex flex-col">
              <span className="text-body font-medium">{preference.label}</span>
              <span className="text-small text-secondary">{preference.description}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
