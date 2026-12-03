'use client';

import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import type { AdminSetting } from '@/lib/admin';
import { api, call } from '@/lib/api/client';

const display = (value: string) => (value === 'true' ? 'Oui' : value === 'false' ? 'Non' : value);

// Réglages (CU-ADM-04) : en lecture seule ; ils se changent dans la configuration du serveur.
export function SettingsList() {
  const [settings, setSettings] = useState<AdminSetting[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void call(api.GET('/api/v1/admin/settings')).then((result) =>
      result.ok ? setSettings(result.data) : setFailed(true),
    );
  }, []);

  if (failed) {
    return <FormAlert>Impossible de charger les réglages. Réessayez plus tard.</FormAlert>;
  }
  if (!settings) return <p className="text-body text-secondary">Chargement…</p>;
  const groups = [...new Set(settings.map((setting) => setting.group))];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Réglages</h1>
        <p className="text-body text-secondary">
          Valeurs en vigueur, en lecture seule : elles se changent dans la configuration du serveur,
          puis au redémarrage.
        </p>
      </div>
      {groups.map((group) => (
        <Card key={group} title={group}>
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[1fr_auto]">
            {settings
              .filter((setting) => setting.group === group)
              .map((setting) => (
                <div key={setting.key} className="contents">
                  <dt className="text-small">
                    {setting.label}
                    <span className="block text-caption text-secondary">{setting.key}</span>
                  </dt>
                  <dd className="text-small font-medium sm:text-right">
                    {display(setting.value)}
                    {setting.unit && ` ${setting.unit}`}
                  </dd>
                </div>
              ))}
          </dl>
        </Card>
      ))}
    </div>
  );
}
