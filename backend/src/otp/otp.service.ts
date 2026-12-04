import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { BadRequestException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../audit/audit.service.js';
import type { Env } from '../config/env.schema.js';
import { EmailSender } from '../email/email-sender.js';
import type { OtpChannel, OtpPurpose } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RateLimiter } from '../redis/rate-limiter.service.js';
import { SmsSender } from '../sms/sms-sender.js';

export const OTP_POLICY = {
  codeTtlSeconds: 10 * 60,
  maxAttempts: 5,
  resendCooldownSeconds: 60,
  maxPerRecipientPerHour: 5,
  maxPerAccountPerHour: 10,
  maxPerIpPerHour: 20,
} as const;

const INVALID_CODE = 'Code invalide ou expiré.';

const smsMessages: Partial<Record<OtpPurpose, (code: string) => string>> = {
  PHONE_VERIFICATION: (code) =>
    `Dohoun : votre code de vérification est ${code}. Il expire dans 10 minutes. Ne le communiquez à personne.`,
  AGENCY_OWNERSHIP_TRANSFER: (code) =>
    `Dohoun : votre code pour transférer la titularité de votre agence est ${code}. Il expire dans 10 minutes. Si vous n'avez rien demandé, ne le communiquez à personne.`,
  PAYOUT_ACCOUNT_CHANGE: (code) =>
    `Dohoun : votre code pour modifier le compte qui reçoit vos versements est ${code}. Il expire dans 10 minutes. Si vous n'avez rien demandé, ne le communiquez à personne.`,
  INSPECTION_SIGNATURE: (code) =>
    `Dohoun : votre code pour signer l'état des lieux du véhicule est ${code}. Il expire dans 10 minutes. Ne le donnez qu'après avoir vérifié les photos et les relevés.`,
  PASSWORD_RESET: (code) =>
    `Dohoun : votre code de réinitialisation est ${code}. Il expire dans 10 minutes. Si vous n'avez rien demandé, ignorez ce message.`,
};

const emailMessages: Partial<
  Record<OtpPurpose, (code: string) => { subject: string; text: string }>
> = {
  EMAIL_VERIFICATION: (code) => ({
    subject: `${code} est votre code de confirmation Dohoun`,
    text: `Bienvenue sur Dohoun ! Votre code de confirmation est ${code}. Il expire dans 10 minutes. Si vous n'avez pas créé de compte, ignorez cet e-mail.`,
  }),
  ACCOUNT_DELETION: (code) => ({
    subject: `${code} est votre code pour supprimer votre compte Dohoun`,
    text: `Votre code pour confirmer la suppression de votre compte Dohoun est ${code}. Il expire dans 10 minutes. Si vous n'avez rien demandé, ignorez cet e-mail et changez votre mot de passe Google.`,
  }),
  PASSWORD_RESET: (code) => ({
    subject: `${code} est votre code de réinitialisation Dohoun`,
    text: `Votre code pour choisir un nouveau mot de passe est ${code}. Il expire dans 10 minutes. Si vous n'avez rien demandé, ignorez cet e-mail : votre mot de passe reste inchangé.`,
  }),
};

export interface OtpTarget {
  channel: OtpChannel;
  recipient: string;
  purpose: OtpPurpose;
}

export interface OtpRequest extends OtpTarget {
  ipAddress?: string | null;
  // Plafond par compte : un compte ne peut pas faire envoyer des codes à une multitude de destinataires
  // (pompage de SMS), même en changeant d'adresse IP.
  accountId?: string;
}

@Injectable()
export class OtpService {
  private readonly secret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsSender,
    private readonly email: EmailSender,
    private readonly rateLimiter: RateLimiter,
    private readonly audit: AuditService,
    config: ConfigService<Env, true>,
  ) {
    this.secret = config.get('OTP_SECRET', { infer: true });
  }

  async request({
    channel,
    recipient,
    purpose,
    ipAddress,
    accountId,
  }: OtpRequest): Promise<{ expiresAt: Date }> {
    const send = this.sender(channel, purpose);
    await this.enforceLimits({ channel, recipient, purpose }, ipAddress, accountId);

    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + OTP_POLICY.codeTtlSeconds * 1000);

    await this.prisma.$transaction([
      this.prisma.otpChallenge.updateMany({
        where: { channel, recipient, purpose, consumedAt: null, expiresAt: { gt: now } },
        data: { expiresAt: now },
      }),
      this.prisma.otpChallenge.create({
        data: {
          channel,
          recipient,
          purpose,
          codeHash: this.hash({ channel, recipient, purpose }, code),
          ipAddress,
          expiresAt,
        },
      }),
    ]);

    await send(recipient, code);
    await this.audit.record({
      action: 'otp.requested',
      targetType: targetType(channel),
      targetId: recipient,
      ipAddress,
      metadata: { purpose, channel },
    });
    return { expiresAt };
  }

  async verify(target: OtpTarget & { code: string }): Promise<string> {
    const { channel, recipient, purpose, code } = target;
    if (!/^\d{6}$/.test(code)) throw new BadRequestException(INVALID_CODE);

    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { channel, recipient, purpose, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge) throw new BadRequestException(INVALID_CODE);

    const { attempts } = await this.prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { attempts: { increment: 1 } },
      select: { attempts: true },
    });
    const expected = Buffer.from(challenge.codeHash, 'hex');
    const received = Buffer.from(this.hash(target, code), 'hex');
    if (attempts > OTP_POLICY.maxAttempts || !timingSafeEqual(expected, received)) {
      throw new BadRequestException(INVALID_CODE);
    }

    const { count } = await this.prisma.otpChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (count !== 1) throw new BadRequestException(INVALID_CODE);

    await this.audit.record({
      action: 'otp.verified',
      targetType: targetType(channel),
      targetId: recipient,
      metadata: { purpose, channel },
    });
    return challenge.id;
  }

  private sender(channel: OtpChannel, purpose: OtpPurpose) {
    if (channel === 'SMS') {
      const message = smsMessages[purpose];
      if (!message) throw new Error(`Aucun SMS prévu pour ${purpose}`);
      return (to: string, code: string) => this.sms.send(to, message(code));
    }
    const message = emailMessages[purpose];
    if (!message) throw new Error(`Aucun e-mail prévu pour ${purpose}`);
    return (to: string, code: string) => this.email.send({ to, ...message(code) });
  }

  private async enforceLimits(
    { channel, recipient, purpose }: OtpTarget,
    ipAddress?: string | null,
    accountId?: string,
  ) {
    const checks = [
      () =>
        this.rateLimiter.cooldown(
          `otp:${channel}:${purpose}:${recipient}`,
          OTP_POLICY.resendCooldownSeconds,
        ),
      () =>
        this.rateLimiter.consume(
          `otp:${channel}:${recipient}`,
          OTP_POLICY.maxPerRecipientPerHour,
          3600,
        ),
      ...(accountId
        ? [
            () =>
              this.rateLimiter.consume(
                `otp:account:${accountId}`,
                OTP_POLICY.maxPerAccountPerHour,
                3600,
              ),
          ]
        : []),
      ...(ipAddress
        ? [() => this.rateLimiter.consume(`otp:ip:${ipAddress}`, OTP_POLICY.maxPerIpPerHour, 3600)]
        : []),
    ];
    for (const check of checks) {
      const { allowed, retryAfterSeconds } = await check();
      if (!allowed) {
        throw new HttpException(
          `Trop de demandes de code. Réessayez dans ${retryAfterSeconds} s.`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
  }

  private hash({ channel, recipient, purpose }: OtpTarget, code: string): string {
    return createHmac('sha256', this.secret)
      .update(`${channel}:${purpose}:${recipient}:${code}`)
      .digest('hex');
  }
}

const targetType = (channel: OtpChannel) => (channel === 'SMS' ? 'phone' : 'email');
