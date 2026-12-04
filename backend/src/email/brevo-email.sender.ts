import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { EmailSender, type EmailMessage, maskEmail } from './email-sender.js';

// Envoi par l'API transactionnelle de Brevo (documentation/NOTIFICATIONS.md, « Fournisseurs »).

export const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';

export interface BrevoOptions {
  apiKey: string;
  fromAddress: string;
  fromName: string;
  replyTo?: string;
  apiUrl?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

interface BrevoError {
  code?: string;
  message?: string;
}

export const EMAIL_UNAVAILABLE = 'L’envoi de l’e-mail a échoué. Réessayez dans quelques minutes.';

export class BrevoEmailSender extends EmailSender {
  private readonly logger = new Logger('E-mail');
  private readonly fetch: typeof fetch;

  constructor(private readonly options: BrevoOptions) {
    super();
    this.fetch = options.fetch ?? globalThis.fetch;
  }

  async send({ to, subject, text, html, headers }: EmailMessage): Promise<void> {
    const body = {
      sender: { email: this.options.fromAddress, name: this.options.fromName },
      to: [{ email: to }],
      ...(this.options.replyTo ? { replyTo: { email: this.options.replyTo } } : {}),
      subject,
      textContent: text,
      ...(html ? { htmlContent: html } : {}),
      ...(headers && Object.keys(headers).length > 0 ? { headers } : {}),
    };
    let response: Response;
    try {
      response = await this.fetch(this.options.apiUrl ?? BREVO_API_URL, {
        method: 'POST',
        headers: {
          'api-key': this.options.apiKey,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 10_000),
      });
    } catch (error) {
      this.logger.error(`Brevo injoignable pour ${maskEmail(to)} : ${(error as Error).message}`);
      throw new ServiceUnavailableException(EMAIL_UNAVAILABLE);
    }
    if (response.ok) {
      this.logger.log(`→ ${maskEmail(to)} : ${subject}`);
      return;
    }
    const error = await readError(response);
    this.logger.error(
      `Brevo ${response.status}${error.code ? ` ${error.code}` : ''} pour ${maskEmail(to)} : ${error.message ?? 'erreur'}`,
    );
    throw new ServiceUnavailableException(EMAIL_UNAVAILABLE);
  }
}

async function readError(response: Response): Promise<BrevoError> {
  const text = await response.text();
  try {
    return text ? (JSON.parse(text) as BrevoError) : {};
  } catch {
    return { message: text.slice(0, 200) };
  }
}
