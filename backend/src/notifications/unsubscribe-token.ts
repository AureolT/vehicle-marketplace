import { createHmac, timingSafeEqual } from 'node:crypto';
import type { EmailFamily } from '../generated/prisma/client.js';

// Lien « Ne plus recevoir ces e-mails » (CU-NOT-01, variante A) : propre au compte et à la famille,
// signé par le serveur, sans adresse ni nom. La clé est dérivée du secret du serveur avec une étiquette
// propre à cet usage : un jeton de désinscription ne vaut rien ailleurs.
const FAMILIES: EmailFamily[] = ['REMINDERS', 'REVIEWS'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export class UnsubscribeTokens {
  private readonly key: Buffer;

  constructor(serverSecret: string) {
    this.key = createHmac('sha256', serverSecret).update('dohoun:email-unsubscribe:v1').digest();
  }

  sign(userId: string, family: EmailFamily): string {
    return `${userId}.${family}.${this.signature(userId, family)}`;
  }

  verify(token: string): { userId: string; family: EmailFamily } | null {
    const [userId = '', family = '', signature = '', ...rest] = token.split('.');
    if (rest.length > 0 || !UUID.test(userId) || !FAMILIES.includes(family as EmailFamily)) {
      return null;
    }
    const expected = Buffer.from(this.signature(userId, family as EmailFamily));
    const given = Buffer.from(signature);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    return { userId, family: family as EmailFamily };
  }

  private signature(userId: string, family: EmailFamily) {
    return createHmac('sha256', this.key).update(`${userId}:${family}`).digest('base64url');
  }
}
