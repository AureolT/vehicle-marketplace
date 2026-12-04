import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { toGsm7 } from './gsm7.js';
import { maskPhone, SmsSender } from './sms-sender.js';

// Envoi par l'API « Simple transactional » de BulkGate (documentation/NOTIFICATIONS.md, « Fournisseurs »).
// Sans réponse du serveur principal, BulkGate demande de reposer la requête sur son serveur de secours ;
// la vérification des doublons (même texte, même numéro, 5 minutes) évite un double envoi.

export const BULKGATE_API_URL = 'https://portal.bulkgate.com/api/1.0/simple/transactional';
export const BULKGATE_BACKUP_URL = 'https://backup1.bulkgate.com/api/1.0/simple/transactional';

export interface BulkGateOptions {
  applicationId: string;
  applicationToken: string;
  // Expéditeur alphanumérique enregistré auprès des opérateurs (« Dohoun ») ; sans lui, numéro système.
  senderId?: string;
  apiUrl?: string;
  backupUrl?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

interface BulkGateReply {
  data?: { status?: string; sms_id?: string };
  type?: string;
  code?: number;
  error?: string;
}

const ACCEPTED = new Set(['accepted', 'sent', 'scheduled']);

export const SMS_UNAVAILABLE = 'L’envoi du SMS a échoué. Réessayez dans quelques minutes.';

export class BulkGateSmsSender extends SmsSender {
  private readonly logger = new Logger('SMS');
  private readonly fetch: typeof fetch;

  constructor(private readonly options: BulkGateOptions) {
    super();
    this.fetch = options.fetch ?? globalThis.fetch;
  }

  async send(to: string, message: string): Promise<void> {
    const { text, unicode } = toGsm7(message);
    const body = JSON.stringify({
      application_id: this.options.applicationId,
      application_token: this.options.applicationToken,
      // Numéro au format international sans « + » (les numéros sont stockés en E.164).
      number: to.replace(/^\+/, ''),
      text,
      unicode,
      ...(this.options.senderId
        ? { sender_id: 'gText', sender_id_value: this.options.senderId }
        : { sender_id: 'gSystem' }),
      duplicates_check: 'on',
    });

    let reply = await this.post(this.options.apiUrl ?? BULKGATE_API_URL, body);
    if (reply === 'unreachable') {
      reply = await this.post(this.options.backupUrl ?? BULKGATE_BACKUP_URL, body);
    }
    if (reply === 'unreachable') {
      this.logger.error(`BulkGate injoignable pour ${maskPhone(to)}`);
      throw new ServiceUnavailableException(SMS_UNAVAILABLE);
    }
    const { status, payload } = reply;
    if (status < 300 && payload.data?.status && ACCEPTED.has(payload.data.status)) {
      this.logger.log(
        `→ ${maskPhone(to)} : SMS ${payload.data.sms_id ?? ''} ${payload.data.status}`,
      );
      return;
    }
    this.logger.error(
      `BulkGate ${status} ${payload.type ?? payload.data?.status ?? 'réponse inattendue'} pour ${maskPhone(to)}${payload.error ? ` : ${payload.error}` : ''}`,
    );
    throw new ServiceUnavailableException(SMS_UNAVAILABLE);
  }

  private async post(
    url: string,
    body: string,
  ): Promise<{ status: number; payload: BulkGateReply } | 'unreachable'> {
    let response: Response;
    try {
      response = await this.fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body,
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 10_000),
      });
    } catch {
      return 'unreachable';
    }
    if (response.status >= 500) return 'unreachable';
    const text = await response.text();
    try {
      return { status: response.status, payload: text ? (JSON.parse(text) as BulkGateReply) : {} };
    } catch {
      return { status: response.status, payload: { error: text.slice(0, 200) } };
    }
  }
}
