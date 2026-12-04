import { parseArgs } from 'node:util';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { emailSchema } from '../auth/auth.schemas.js';
import { normalizeMobilePhone } from '../common/phone.js';
import { type Env, validateEnv } from '../config/env.schema.js';
import { EmailSender } from '../email/email-sender.js';
import { EmailModule } from '../email/email.module.js';
import { renderNotificationEmail } from '../notifications/email-template.js';
import { SmsSender } from '../sms/sms-sender.js';
import { SmsModule } from '../sms/sms.module.js';

// Envoi d'essai par les fournisseurs configurés (documentation/NOTIFICATIONS.md, « Fournisseurs ») :
// vérifie la clé, l'expéditeur, l'authentification du domaine et la livraison avant la mise en ligne.
//   node dist/cli/send-test-message.js --email adresse@exemple.bj --phone "01 97 00 00 00"

const usage =
  'Usage : node dist/cli/send-test-message.js [--email adresse@exemple.bj] [--phone "01 97 00 00 00"]';

const { values } = parseArgs({ options: { email: { type: 'string' }, phone: { type: 'string' } } });

const email = values.email ? emailSchema.safeParse(values.email) : null;
if (email && !email.success) {
  console.error(`Adresse e-mail invalide.\n${usage}`);
  process.exit(1);
}
const phone = values.phone ? normalizeMobilePhone(values.phone) : null;
if (values.phone && !phone) {
  console.error(`Numéro de mobile invalide.\n${usage}`);
  process.exit(1);
}
if (!email && !phone) {
  console.error(usage);
  process.exit(1);
}

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env'], validate: validateEnv }),
    EmailModule,
    SmsModule,
  ],
})
class SendTestModule {}

const app = await NestFactory.createApplicationContext(SendTestModule, {
  logger: ['log', 'error', 'warn'],
});
const config = app.get<ConfigService<Env, true>>(ConfigService);
const frontendUrl = config.get('FRONTEND_URL', { infer: true });
let failed = false;

if (email?.success) {
  // Même mise en forme et même en-tête de désinscription qu'un rappel, pour tout vérifier d'un coup.
  const content = renderNotificationEmail({
    firstName: 'équipe',
    title: 'E-mail d’essai',
    body: 'Cet e-mail vérifie l’envoi par le fournisseur configuré, l’expéditeur et l’authentification du domaine (SPF, DKIM, DMARC).',
    url: frontendUrl,
    unsubscribe: { label: 'Lien de désinscription (essai)', url: `${frontendUrl}/desinscription` },
  });
  try {
    await app.get(EmailSender).send({
      to: email.data,
      ...content,
      headers: { 'List-Unsubscribe': `<${frontendUrl}/desinscription>` },
    });
    console.log(`E-mail d’essai envoyé (${config.get('EMAIL_PROVIDER', { infer: true })}).`);
  } catch (error) {
    failed = true;
    console.error(`E-mail d’essai refusé : ${(error as Error).message}`);
  }
}

if (phone) {
  try {
    await app.get(SmsSender).send(phone, 'Dohoun : SMS d’essai. Aucune action n’est nécessaire.');
    console.log(`SMS d’essai envoyé (${config.get('SMS_PROVIDER', { infer: true })}).`);
  } catch (error) {
    failed = true;
    console.error(`SMS d’essai refusé : ${(error as Error).message}`);
  }
}

await app.close();
process.exit(failed ? 1 : 0);
