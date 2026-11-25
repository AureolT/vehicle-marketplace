import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { BadRequestException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../audit/audit.service.js';
import type { Env } from '../config/env.schema.js';
import type { OtpPurpose } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RateLimiter } from '../redis/rate-limiter.service.js';
import { SmsSender } from '../sms/sms-sender.js';

export const OTP_POLICY = {
  codeTtlSeconds: 10 * 60,
  maxAttempts: 5,
  resendCooldownSeconds: 60,
  maxPerPhonePerHour: 5,
  maxPerIpPerHour: 20,
} as const;

const INVALID_CODE = 'Code invalide ou expiré.';

const messages: Record<OtpPurpose, (code: string) => string> = {
  SIGNUP: (code) =>
    `Dohoun : votre code de vérification est ${code}. Il expire dans 10 minutes. Ne le communiquez à personne.`,
  PASSWORD_RESET: (code) =>
    `Dohoun : votre code de réinitialisation est ${code}. Il expire dans 10 minutes. Si vous n'avez rien demandé, ignorez ce message.`,
};

export interface OtpRequest {
  phone: string;
  purpose: OtpPurpose;
  ipAddress?: string | null;
}

@Injectable()
export class OtpService {
  private readonly secret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsSender,
    private readonly rateLimiter: RateLimiter,
    private readonly audit: AuditService,
    config: ConfigService<Env, true>,
  ) {
    this.secret = config.get('OTP_SECRET', { infer: true });
  }

  async request({ phone, purpose, ipAddress }: OtpRequest): Promise<{ expiresAt: Date }> {
    await this.enforceLimits(phone, purpose, ipAddress);

    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + OTP_POLICY.codeTtlSeconds * 1000);

    await this.prisma.$transaction([
      this.prisma.otpChallenge.updateMany({
        where: { phone, purpose, consumedAt: null, expiresAt: { gt: now } },
        data: { expiresAt: now },
      }),
      this.prisma.otpChallenge.create({
        data: { phone, purpose, codeHash: this.hash(phone, purpose, code), ipAddress, expiresAt },
      }),
    ]);

    await this.sms.send(phone, messages[purpose](code));
    await this.audit.record({
      action: 'otp.requested',
      targetType: 'phone',
      targetId: phone,
      ipAddress,
      metadata: { purpose },
    });
    return { expiresAt };
  }

  async notify({ phone, purpose, ipAddress }: OtpRequest, message: string): Promise<void> {
    await this.enforceLimits(phone, purpose, ipAddress);
    await this.sms.send(phone, message);
    await this.audit.record({
      action: 'otp.notice',
      targetType: 'phone',
      targetId: phone,
      ipAddress,
      metadata: { purpose },
    });
  }

  async verify({ phone, purpose, code }: OtpRequest & { code: string }): Promise<string> {
    if (!/^\d{6}$/.test(code)) throw new BadRequestException(INVALID_CODE);

    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { phone, purpose, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge) throw new BadRequestException(INVALID_CODE);

    const { attempts } = await this.prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { attempts: { increment: 1 } },
      select: { attempts: true },
    });
    const expected = Buffer.from(challenge.codeHash, 'hex');
    const received = Buffer.from(this.hash(phone, purpose, code), 'hex');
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
      targetType: 'phone',
      targetId: phone,
      metadata: { purpose },
    });
    return challenge.id;
  }

  private async enforceLimits(phone: string, purpose: OtpPurpose, ipAddress?: string | null) {
    const checks = [
      () => this.rateLimiter.cooldown(`otp:${purpose}:${phone}`, OTP_POLICY.resendCooldownSeconds),
      () => this.rateLimiter.consume(`otp:phone:${phone}`, OTP_POLICY.maxPerPhonePerHour, 3600),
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

  private hash(phone: string, purpose: OtpPurpose, code: string): string {
    return createHmac('sha256', this.secret).update(`${purpose}:${phone}:${code}`).digest('hex');
  }
}
