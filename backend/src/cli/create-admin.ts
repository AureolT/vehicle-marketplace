import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { AuditService } from '../audit/audit.service.js';
import { PasswordService } from '../auth/password.service.js';
import { normalizeMobilePhone } from '../common/phone.js';
import { PrismaService } from '../prisma/prisma.service.js';

const usage =
  'Usage : pnpm --filter backend admin:create --phone "01 97 00 00 00" --first-name Prénom --last-name Nom';

const { values } = parseArgs({
  options: {
    phone: { type: 'string' },
    'first-name': { type: 'string' },
    'last-name': { type: 'string' },
  },
});

const phone = values.phone ? normalizeMobilePhone(values.phone) : null;
if (!phone) {
  console.error(`Numéro de mobile manquant ou invalide.\n${usage}`);
  process.exit(1);
}

const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
const prisma = app.get(PrismaService);
const audit = app.get(AuditService);

try {
  const existing = await prisma.user.findUnique({ where: { phone }, select: { id: true } });

  if (existing) {
    const { count } = await prisma.userRole.createMany({
      data: { userId: existing.id, role: 'ADMIN' },
      skipDuplicates: true,
    });
    await audit.record({
      action: 'admin.bootstrap',
      actorId: null,
      targetType: 'user',
      targetId: existing.id,
      metadata: { mode: 'promote', alreadyAdmin: count === 0 },
    });
    console.log(
      count === 0
        ? 'Ce compte est déjà administrateur.'
        : 'Compte existant promu administrateur. Son mot de passe est inchangé.',
    );
  } else {
    const firstName = values['first-name']?.trim();
    const lastName = values['last-name']?.trim();
    if (!firstName || !lastName) {
      console.error(`Prénom et nom obligatoires pour créer un compte.\n${usage}`);
      process.exitCode = 1;
    } else {
      const password = randomBytes(18).toString('base64url');
      const user = await prisma.user.create({
        data: {
          phone,
          phoneVerifiedAt: new Date(),
          passwordHash: await app.get(PasswordService).hash(password),
          firstName,
          lastName,
          roles: { create: [{ role: 'ADMIN' }, { role: 'RENTER' }] },
        },
        select: { id: true },
      });
      await audit.record({
        action: 'admin.bootstrap',
        actorId: null,
        targetType: 'user',
        targetId: user.id,
        metadata: { mode: 'create' },
      });
      console.log('Compte administrateur créé.');
      console.log(`  Numéro : ${phone}`);
      console.log(`  Mot de passe provisoire : ${password}`);
      console.log('Ce mot de passe ne sera plus affiché : changez-le dès la première connexion.');
    }
  }
} finally {
  await app.close();
}
