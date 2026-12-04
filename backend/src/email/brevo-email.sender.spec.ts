import { ServiceUnavailableException } from '@nestjs/common';
import { BREVO_API_URL, BrevoEmailSender } from './brevo-email.sender.js';

interface Call {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function setup(reply: { status?: number; body?: unknown } | Error = { status: 201 }) {
  const calls: Call[] = [];
  const fetch = vi.fn(async (url: string, init: { headers: object; body: string }) => {
    calls.push({
      url,
      headers: init.headers as Record<string, string>,
      body: JSON.parse(init.body) as Record<string, unknown>,
    });
    if (reply instanceof Error) throw reply;
    return new Response(JSON.stringify(reply.body ?? { messageId: '<1@relay>' }), {
      status: reply.status ?? 201,
    });
  });
  const sender = new BrevoEmailSender({
    apiKey: 'xkeysib-test',
    fromAddress: 'notifications@dohoun.test',
    fromName: 'Dohoun',
    replyTo: 'contact@dohoun.test',
    fetch: fetch as unknown as typeof globalThis.fetch,
  });
  return { sender, calls };
}

describe('BrevoEmailSender', () => {
  it('envoie le texte, le HTML et les en-têtes avec la clé d’API', async () => {
    const { sender, calls } = setup();
    await sender.send({
      to: 'aicha@example.com',
      subject: 'Rappel',
      text: 'Bonjour',
      html: '<p>Bonjour</p>',
      headers: { 'List-Unsubscribe': '<https://dohoun.test/desinscription?jeton=x>' },
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(BREVO_API_URL);
    expect(calls[0]!.headers['api-key']).toBe('xkeysib-test');
    expect(calls[0]!.body).toEqual({
      sender: { email: 'notifications@dohoun.test', name: 'Dohoun' },
      to: [{ email: 'aicha@example.com' }],
      replyTo: { email: 'contact@dohoun.test' },
      subject: 'Rappel',
      textContent: 'Bonjour',
      htmlContent: '<p>Bonjour</p>',
      headers: { 'List-Unsubscribe': '<https://dohoun.test/desinscription?jeton=x>' },
    });
  });

  it('n’envoie ni HTML ni en-têtes absents', async () => {
    const { sender, calls } = setup();
    await sender.send({ to: 'aicha@example.com', subject: 'Code', text: '123456' });
    expect(calls[0]!.body).not.toHaveProperty('htmlContent');
    expect(calls[0]!.body).not.toHaveProperty('headers');
  });

  it('refuse proprement une erreur de Brevo, sans exposer le détail', async () => {
    const { sender } = setup({
      status: 400,
      body: { code: 'unauthorized', message: 'Key not found' },
    });
    await expect(sender.send({ to: 'a@example.com', subject: 's', text: 't' })).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('refuse proprement quand Brevo ne répond pas', async () => {
    const { sender } = setup(new Error('timeout'));
    await expect(sender.send({ to: 'a@example.com', subject: 's', text: 't' })).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
