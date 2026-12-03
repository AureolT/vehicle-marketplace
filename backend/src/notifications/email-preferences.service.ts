import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../auth/session.service.js';
import type { EmailFamily } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  EMAIL_FAMILIES,
  type EmailFamilyKey,
  familyInfo,
  isOptionalFamily,
} from './email-families.js';
import { UnsubscribeTokens } from './unsubscribe-token.js';

const invalidLink = () => new BadRequestException('Lien invalide.');

// Choix des e-mails (CU-NOT-01) : un compte coupe ou rétablit les familles facultatives, depuis son
// compte ou par le lien signé d'un e-mail.
@Injectable()
export class EmailPreferencesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: UnsubscribeTokens,
    private readonly audit: AuditService,
  ) {}

  async list(userId: string) {
    const optOuts = await this.optOuts(userId);
    return {
      families: EMAIL_FAMILIES.map((info) => ({
        ...info,
        enabled: !info.optional || !optOuts.has(info.family as EmailFamily),
      })),
    };
  }

  async update(userId: string, family: EmailFamilyKey, enabled: boolean, context: RequestContext) {
    if (!isOptionalFamily(family)) {
      throw new BadRequestException(
        `family: les e-mails « ${familyInfo(family).label} » partent toujours`,
      );
    }
    await this.set(userId, family, enabled, 'account', context);
    return this.list(userId);
  }

  async fromLink(token: string) {
    const { userId, family } = await this.resolve(token);
    return this.state(userId, family);
  }

  async updateFromLink(token: string, enabled: boolean, context: RequestContext) {
    const { userId, family } = await this.resolve(token);
    await this.set(userId, family, enabled, 'link', context);
    return this.state(userId, family);
  }

  private async resolve(token: string) {
    const claim = this.tokens.verify(token);
    if (!claim) throw invalidLink();
    const user = await this.prisma.user.count({ where: { id: claim.userId } });
    if (user === 0) throw invalidLink();
    return claim;
  }

  private async state(userId: string, family: EmailFamily) {
    const optOuts = await this.optOuts(userId);
    return { family, label: familyInfo(family).label, enabled: !optOuts.has(family) };
  }

  private async set(
    userId: string,
    family: EmailFamily,
    enabled: boolean,
    source: 'account' | 'link',
    context: RequestContext,
  ) {
    const changed = enabled
      ? (await this.prisma.emailOptOut.deleteMany({ where: { userId, family } })).count
      : (
          await this.prisma.emailOptOut.createMany({
            data: [{ userId, family }],
            skipDuplicates: true,
          })
        ).count;
    if (changed === 0) return;
    await this.audit.record({
      action: 'email.preference.changed',
      actorId: source === 'account' ? userId : null,
      targetType: 'user',
      targetId: userId,
      ...context,
      metadata: { family, enabled, source },
    });
  }

  private async optOuts(userId: string): Promise<Set<EmailFamily>> {
    const rows = await this.prisma.emailOptOut.findMany({
      where: { userId },
      select: { family: true },
    });
    return new Set(rows.map(({ family }) => family));
  }
}
