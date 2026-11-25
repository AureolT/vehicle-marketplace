import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import {
  type AuthenticatedUser,
  type RequestContext,
  SessionService,
  toAuthenticatedUser,
  userSelect,
} from '../auth/session.service.js';
import type { Prisma, UserStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AdminUserListQuery, UpdateUserStatusInput } from './admin.schemas.js';

type SelectedUser = Prisma.UserGetPayload<{ select: typeof userSelect }>;

export interface AdminUser extends AuthenticatedUser {
  status: UserStatus;
}

const toAdminUser = (user: SelectedUser): AdminUser => ({
  ...toAuthenticatedUser(user),
  status: user.status,
});

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  async list({ limit, cursor, search }: AdminUserListQuery) {
    const where: Prisma.UserWhereInput = {
      ...(cursor ? { id: { lt: cursor } } : {}),
      ...(search
        ? {
            OR: [
              { phone: { contains: search.replace(/[^\d+]/g, '') || search } },
              { firstName: { contains: search, mode: 'insensitive' } },
              { lastName: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const users = await this.prisma.user.findMany({
      where,
      orderBy: { id: 'desc' },
      take: limit + 1,
      select: userSelect,
    });
    const page = users.slice(0, limit);
    return {
      data: page.map(toAdminUser),
      nextCursor: users.length > limit ? (page.at(-1)?.id ?? null) : null,
    };
  }

  async setStatus(
    admin: AuthenticatedUser,
    userId: string,
    { status, reason }: UpdateUserStatusInput,
    context: RequestContext,
  ): Promise<AdminUser> {
    if (userId === admin.id) {
      throw new BadRequestException(
        'Vous ne pouvez pas modifier le statut de votre propre compte.',
      );
    }
    const exists = await this.prisma.user.count({ where: { id: userId } });
    if (!exists) throw new NotFoundException('Utilisateur introuvable.');

    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { status },
      select: userSelect,
    });
    const revokedSessions =
      status === 'SUSPENDED' ? await this.sessions.revokeAllForUser(userId) : 0;
    await this.audit.record({
      action: status === 'SUSPENDED' ? 'admin.user.suspended' : 'admin.user.reactivated',
      actorId: admin.id,
      targetType: 'user',
      targetId: userId,
      ...context,
      metadata: { reason, revokedSessions },
    });
    return toAdminUser(user);
  }
}
