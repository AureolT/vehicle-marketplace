import type { HttpException, INestApplication } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { OTP_POLICY, OtpService } from '../src/otp/otp.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { REDIS } from '../src/redis/redis.constants.js';
import { SmsSender } from '../src/sms/sms-sender.js';
import { FakeSmsSender } from './support/fake-sms.sender.js';
import { resetState } from './support/reset.js';

const phone = '+2290197000000';

async function statusOf(promise: Promise<unknown>): Promise<number> {
  try {
    await promise;
    return 200;
  } catch (error) {
    return (error as HttpException).getStatus();
  }
}

describe('OtpService (intégration base + Redis)', () => {
  let app: INestApplication;
  let otp: OtpService;
  let prisma: PrismaService;
  const sms = new FakeSmsSender();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SmsSender)
      .useValue(sms)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    otp = app.get(OtpService);
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetState(app);
    sms.clear();
  });

  afterAll(async () => {
    await app.close();
  });

  it('envoie un code à 6 chiffres et le valide une seule fois', async () => {
    const { expiresAt } = await otp.request({
      channel: 'SMS',
      recipient: phone,
      purpose: 'PHONE_VERIFICATION',
      ipAddress: '10.0.0.1',
    });
    expect(expiresAt.getTime() - Date.now()).toBeGreaterThan(9 * 60 * 1000);

    const code = sms.lastCodeFor(phone);
    expect(sms.sent[0]?.message).toContain('Dohoun');
    await expect(
      otp.verify({ channel: 'SMS', recipient: phone, purpose: 'PHONE_VERIFICATION', code }),
    ).resolves.toEqual(expect.any(String));
    expect(
      await statusOf(
        otp.verify({ channel: 'SMS', recipient: phone, purpose: 'PHONE_VERIFICATION', code }),
      ),
    ).toBe(400);
  });

  it('ne stocke jamais le code en clair', async () => {
    await otp.request({ channel: 'SMS', recipient: phone, purpose: 'PHONE_VERIFICATION' });
    const code = sms.lastCodeFor(phone);
    const [challenge] = await prisma.otpChallenge.findMany();
    expect(challenge?.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(challenge?.codeHash).not.toContain(code);
  });

  it('refuse un code destiné à un autre usage', async () => {
    await otp.request({ channel: 'SMS', recipient: phone, purpose: 'PHONE_VERIFICATION' });
    const code = sms.lastCodeFor(phone);
    expect(
      await statusOf(
        otp.verify({ channel: 'SMS', recipient: phone, purpose: 'PASSWORD_RESET', code }),
      ),
    ).toBe(400);
  });

  it('bloque le code après 5 erreurs, même si le bon code est ensuite saisi', async () => {
    await otp.request({ channel: 'SMS', recipient: phone, purpose: 'PHONE_VERIFICATION' });
    const code = sms.lastCodeFor(phone);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < OTP_POLICY.maxAttempts; i++) {
      expect(
        await statusOf(
          otp.verify({
            channel: 'SMS',
            recipient: phone,
            purpose: 'PHONE_VERIFICATION',
            code: wrong,
          }),
        ),
      ).toBe(400);
    }
    expect(
      await statusOf(
        otp.verify({ channel: 'SMS', recipient: phone, purpose: 'PHONE_VERIFICATION', code }),
      ),
    ).toBe(400);
  });

  it('refuse un code expiré', async () => {
    await otp.request({ channel: 'SMS', recipient: phone, purpose: 'PHONE_VERIFICATION' });
    const code = sms.lastCodeFor(phone);
    await prisma.$executeRaw`UPDATE otp_challenges SET created_at = now() - interval '20 minutes', expires_at = now() - interval '10 minutes'`;
    expect(
      await statusOf(
        otp.verify({ channel: 'SMS', recipient: phone, purpose: 'PHONE_VERIFICATION', code }),
      ),
    ).toBe(400);
  });

  it("invalide l'ancien code quand un nouveau est envoyé", async () => {
    await otp.request({ channel: 'SMS', recipient: phone, purpose: 'PHONE_VERIFICATION' });
    await resetCooldown(app);
    await otp.request({ channel: 'SMS', recipient: phone, purpose: 'PHONE_VERIFICATION' });
    const active = await prisma.otpChallenge.count({
      where: { recipient: phone, consumedAt: null, expiresAt: { gt: new Date() } },
    });
    expect(active).toBe(1);
    const code = sms.lastCodeFor(phone);
    await expect(
      otp.verify({ channel: 'SMS', recipient: phone, purpose: 'PHONE_VERIFICATION', code }),
    ).resolves.toBeTruthy();
  });

  it('impose un délai entre deux envois au même numéro', async () => {
    await otp.request({ channel: 'SMS', recipient: phone, purpose: 'PHONE_VERIFICATION' });
    expect(
      await statusOf(
        otp.request({ channel: 'SMS', recipient: phone, purpose: 'PHONE_VERIFICATION' }),
      ),
    ).toBe(429);
    expect(sms.sent).toHaveLength(1);
  });

  it('limite le nombre de codes par numéro et par heure', async () => {
    for (let i = 0; i < OTP_POLICY.maxPerRecipientPerHour; i++) {
      await otp.request({ channel: 'SMS', recipient: phone, purpose: 'PHONE_VERIFICATION' });
      await resetCooldown(app);
    }
    expect(
      await statusOf(
        otp.request({ channel: 'SMS', recipient: phone, purpose: 'PHONE_VERIFICATION' }),
      ),
    ).toBe(429);
    expect(sms.sent).toHaveLength(OTP_POLICY.maxPerRecipientPerHour);
  });

  it('limite le nombre de codes par compte, même vers des numéros différents', async () => {
    const accountId = '0196a0f8-0000-7000-8000-00000000abcd';
    for (let i = 0; i < OTP_POLICY.maxPerAccountPerHour; i++) {
      await otp.request({
        channel: 'SMS',
        recipient: `+22901970001${String(i).padStart(2, '0')}`,
        purpose: 'PHONE_VERIFICATION',
        accountId,
      });
    }
    expect(
      await statusOf(
        otp.request({
          channel: 'SMS',
          recipient: '+2290197000999',
          purpose: 'PHONE_VERIFICATION',
          accountId,
        }),
      ),
    ).toBe(429);
  });

  it('limite le nombre de codes par adresse IP et par heure', async () => {
    const ipAddress = '10.0.0.9';
    for (let i = 0; i < OTP_POLICY.maxPerIpPerHour; i++) {
      await otp.request({
        channel: 'SMS',
        recipient: `+22901970000${String(i).padStart(2, '0')}`,
        purpose: 'PHONE_VERIFICATION',
        ipAddress,
      });
    }
    expect(
      await statusOf(
        otp.request({
          channel: 'SMS',
          recipient: '+2290197009999',
          purpose: 'PHONE_VERIFICATION',
          ipAddress,
        }),
      ),
    ).toBe(429);
  });

  it("trace les envois dans le journal d'audit sans le code", async () => {
    await otp.request({
      channel: 'SMS',
      recipient: phone,
      purpose: 'PHONE_VERIFICATION',
      ipAddress: '10.0.0.1',
    });
    const code = sms.lastCodeFor(phone);
    const events = await prisma.auditEvent.findMany();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      action: 'otp.requested',
      targetId: phone,
      ipAddress: '10.0.0.1',
    });
    expect(JSON.stringify(events)).not.toContain(code);
  });
});

async function resetCooldown(app: INestApplication): Promise<void> {
  const redis = app.get<Redis>(REDIS);
  const keys = await redis.keys('cooldown:*');
  if (keys.length) await redis.del(...keys);
}
