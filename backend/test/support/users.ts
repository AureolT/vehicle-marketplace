import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { SESSION_COOKIE } from '../../src/auth/auth.constants.js';
import { PasswordService } from '../../src/auth/password.service.js';
import { SessionService } from '../../src/auth/session.service.js';
import type { Role } from '../../src/generated/prisma/client.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

export const DEFAULT_PASSWORD = 'MonVoyage2026!';

interface TestUserOptions {
  phone?: string | null;
  email?: string;
  phoneVerified?: boolean;
  emailVerified?: boolean;
  firstName?: string;
  lastName?: string;
  roles?: Role[];
  password?: string | null;
}

export async function createUser(app: INestApplication, options: TestUserOptions = {}) {
  const password = options.password === undefined ? DEFAULT_PASSWORD : options.password;
  const phone = options.phone ?? null;
  const user = await app.get(PrismaService).user.create({
    data: {
      phone,
      phoneVerifiedAt: phone && options.phoneVerified !== false ? new Date() : null,
      email: options.email ?? `compte${(phone ?? randomUUID()).replace(/\W/g, '')}@example.com`,
      emailVerifiedAt: options.emailVerified === false ? null : new Date(),
      passwordHash: password ? await app.get(PasswordService).hash(password) : null,
      firstName: options.firstName ?? 'Rodrigue',
      lastName: options.lastName ?? 'Houngbo',
      roles: { create: (options.roles ?? ['RENTER']).map((role) => ({ role })) },
    },
  });
  return { user, cookie: await openSession(app, user.id) };
}

export async function openSession(app: INestApplication, userId: string): Promise<string> {
  const { token } = await app.get(SessionService).create(userId, {});
  return `${SESSION_COOKIE}=${token}`;
}
