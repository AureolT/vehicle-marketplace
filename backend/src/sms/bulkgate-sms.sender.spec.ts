import { ServiceUnavailableException } from '@nestjs/common';
import { BULKGATE_API_URL, BULKGATE_BACKUP_URL, BulkGateSmsSender } from './bulkgate-sms.sender.js';

type Reply = { status?: number; body?: unknown } | Error;

function setup(replies: Reply[], senderId: string | null = 'Dohoun') {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const fetch = vi.fn(async (url: string, init: { body: string }) => {
    calls.push({ url, body: JSON.parse(init.body) as Record<string, unknown> });
    const reply = replies.shift() ?? {};
    if (reply instanceof Error) throw reply;
    return new Response(
      JSON.stringify(reply.body ?? { data: { status: 'accepted', sms_id: 'tmp1' } }),
      { status: reply.status ?? 200 },
    );
  });
  const sender = new BulkGateSmsSender({
    applicationId: '451',
    applicationToken: 'jeton',
    senderId: senderId ?? undefined,
    fetch: fetch as unknown as typeof globalThis.fetch,
  });
  return { sender, calls };
}

describe('BulkGateSmsSender', () => {
  it('envoie depuis l’expéditeur enregistré, en GSM 7 bits, sans « + »', async () => {
    const { sender, calls } = setup([{}]);
    await sender.send(
      '+2290197000000',
      'Dohoun : 123456 est votre code. Il expire dans 10 minutes.',
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(BULKGATE_API_URL);
    expect(calls[0]!.body).toEqual({
      application_id: '451',
      application_token: 'jeton',
      number: '2290197000000',
      text: 'Dohoun : 123456 est votre code. Il expire dans 10 minutes.',
      unicode: false,
      sender_id: 'gText',
      sender_id_value: 'Dohoun',
      duplicates_check: 'on',
    });
  });

  it('passe par un numéro système tant que l’expéditeur n’est pas configuré', async () => {
    const { sender, calls } = setup([{}], null);
    await sender.send('+2290197000000', 'Code 123456');
    expect(calls[0]!.body).toMatchObject({ sender_id: 'gSystem' });
    expect(calls[0]!.body).not.toHaveProperty('sender_id_value');
  });

  it('reprend sur le serveur de secours quand le principal ne répond pas', async () => {
    const { sender, calls } = setup([new Error('timeout'), {}]);
    await sender.send('+2290197000000', 'Code 123456');
    expect(calls.map(({ url }) => url)).toEqual([BULKGATE_API_URL, BULKGATE_BACKUP_URL]);
    expect(calls[1]!.body).toEqual(calls[0]!.body);
  });

  it('reprend sur le serveur de secours après une erreur 5xx', async () => {
    const { sender, calls } = setup([{ status: 503, body: {} }, {}]);
    await sender.send('+2290197000000', 'Code 123456');
    expect(calls).toHaveLength(2);
  });

  it('refuse proprement une erreur de BulkGate, sans essayer le secours', async () => {
    const { sender, calls } = setup([
      {
        status: 400,
        body: { type: 'invalid_phone_number', code: 400, error: 'Invalid phone number' },
      },
    ]);
    await expect(sender.send('+2290197000000', 'Code')).rejects.toThrow(
      ServiceUnavailableException,
    );
    expect(calls).toHaveLength(1);
  });

  it('refuse un envoi ni accepté ni planifié', async () => {
    const { sender } = setup([{ body: { data: { status: 'error' } } }]);
    await expect(sender.send('+2290197000000', 'Code')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('refuse proprement quand les deux serveurs sont injoignables', async () => {
    const { sender } = setup([new Error('down'), new Error('down')]);
    await expect(sender.send('+2290197000000', 'Code')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
