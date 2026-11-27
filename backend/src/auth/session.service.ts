import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Role } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SESSION_POLICY } from './auth.constants.js';

export interface RequestContext {
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface AuthenticatedUser {
  id: string;
  phone: string | null;
  phoneVerified: boolean;
  email: string;
  emailVerified: boolean;
  firstName: string;
  lastName: string;
  roles: Role[];
  hasPassword: boolean;
  createdAt: Date;
}

export const userSelect = {
  id: true,
  phone: true,
  phoneVerifiedAt: true,
  email: true,
  emailVerifiedAt: true,
  firstName: true,
  lastName: true,
  status: true,
  passwordHash: true,
  createdAt: true,
  roles: { select: { role: true } },
} as const;

export function toAuthenticatedUser(user: {
  id: string;
  phone: string | null;
  phoneVerifiedAt: Date | null;
  email: string;
  emailVerifiedAt: Date | null;
  firstName: string;
  lastName: string;
  passwordHash: string | null;
  createdAt: Date;
  roles: { role: Role }[];
}): AuthenticatedUser {
  return {
    id: user.id,
    phone: user.phone,
    phoneVerified: user.phoneVerifiedAt !== null,
    email: user.email,
    emailVerified: user.emailVerifiedAt !== null,
    firstName: user.firstName,
    lastName: user.lastName,
    roles: user.roles.map(({ role }) => role).sort(),
    hasPassword: user.passwordHash !== null,
    createdAt: user.createdAt,
  };
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class SessionService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    userId: string,
    context: RequestContext,
  ): Promise<{ token: string; expiresAt: Date }> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_POLICY.ttlDays * 24 * 3600 * 1000);
    await this.prisma.session.create({
      data: {
        userId,
        tokenHash: hashToken(token),
        expiresAt,
        ipAddress: context.ipAddress ?? null,
        userAgent: context.userAgent?.slice(0, 512) ?? null,
      },
    });
    return { token, expiresAt };
  }

  async authenticate(token: string): Promise<AuthenticatedUser | null> {
    const now = new Date();
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      select: {
        id: true,
        revokedAt: true,
        expiresAt: true,
        lastUsedAt: true,
        user: { select: userSelect },
      },
    });
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= now ||
      session.user.status !== 'ACTIVE' ||
      // Inscription par e-mail : le compte n'est utilisable qu'une fois l'adresse confirmée.
      !session.user.emailVerifiedAt
    ) {
      return null;
    }
    if (now.getTime() - session.lastUsedAt.getTime() > SESSION_POLICY.touchIntervalSeconds * 1000) {
      await this.prisma.session.update({ where: { id: session.id }, data: { lastUsedAt: now } });
    }
    return toAuthenticatedUser(session.user);
  }

  async revoke(token: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { tokenHash: hashToken(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllForUser(userId: string, exceptToken?: string): Promise<number> {
    const { count } = await this.prisma.session.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptToken ? { NOT: { tokenHash: hashToken(exceptToken) } } : {}),
      },
      data: { revokedAt: new Date() },
    });
    return count;
  }
}
