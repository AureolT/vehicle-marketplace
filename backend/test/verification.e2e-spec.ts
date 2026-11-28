import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import type { FilePurpose, User } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  type SubmitVerification,
  VerificationService,
} from '../src/verification/verification.service.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

const context = { ipAddress: '127.0.0.1', userAgent: 'tests' };

const daysFromToday = (days: number) => {
  const date = new Date(new Date().toISOString().slice(0, 10));
  date.setUTCDate(date.getUTCDate() + days);
  return date;
};

describe('Dossiers de vérification (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let verification: VerificationService;
  let applicant: User;
  let admin: User;

  const file = async (purpose: FilePurpose, ownerId = applicant.id) =>
    (
      await prisma.storedFile.create({
        data: {
          ownerId,
          purpose,
          contentType: 'image/jpeg',
          size: 1024,
          sha256: randomBytes(32).toString('hex'),
          storageKey: `private/${ownerId}/${randomUUID()}`,
        },
      })
    ).id;

  const identity = async (overrides: Partial<SubmitVerification> = {}) =>
    verification.submit(
      applicant.id,
      {
        kind: 'IDENTITY',
        documentType: 'NATIONAL_ID_CARD',
        documentExpiresOn: daysFromToday(365),
        documents: [
          { role: 'FRONT', fileId: await file('IDENTITY_DOCUMENT') },
          { role: 'BACK', fileId: await file('IDENTITY_DOCUMENT') },
          { role: 'SELFIE', fileId: await file('SELFIE') },
        ],
        ...overrides,
      },
      context,
    );

  const agency = () =>
    prisma.agency.create({
      data: {
        name: 'Bill car',
        phone: '+2290197000000',
        city: 'Cotonou',
        createdById: applicant.id,
        members: { create: { userId: applicant.id, role: 'OWNER' } },
      },
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    verification = app.get(VerificationService);
  });

  beforeEach(async () => {
    await resetState(app);
    applicant = (await createUser(app)).user;
    admin = (await createUser(app, { roles: ['ADMIN'] })).user;
  });

  afterAll(async () => {
    await app.close();
  });

  it('enregistre un dossier d’identité en attente, avec ses pièces, et l’inscrit au journal', async () => {
    const request = await identity();
    expect(request).toMatchObject({ kind: 'IDENTITY', status: 'PENDING', reviewedAt: null });
    expect(request.documents.map((d) => d.role).sort()).toEqual(['BACK', 'FRONT', 'SELFIE']);
    expect(await verification.personStatus(applicant.id, 'IDENTITY')).toMatchObject({
      status: 'PENDING',
      requestId: request.id,
    });
    expect(await prisma.auditEvent.count({ where: { action: 'verification.submitted' } })).toBe(1);
  });

  it('refuse un dossier incomplet, une pièce expirée ou un type de pièce incohérent', async () => {
    await expect(
      identity({ documents: [{ role: 'FRONT', fileId: await file('IDENTITY_DOCUMENT') }] }),
    ).rejects.toThrow('documents: pièces manquantes : BACK, SELFIE');
    await expect(identity({ documentExpiresOn: daysFromToday(-1) })).rejects.toThrow(
      'documentExpiresOn: la pièce est expirée',
    );
    await expect(identity({ documentType: 'BENIN_DRIVER_LICENSE' })).rejects.toThrow(
      'documentType: type de pièce non accepté',
    );
    expect(await prisma.verificationRequest.count()).toBe(0);
  });

  it('n’accepte que les fichiers du demandeur, envoyés pour le bon usage', async () => {
    const other = (await createUser(app)).user;
    await expect(
      identity({
        documentType: 'PASSPORT',
        documents: [
          { role: 'FRONT', fileId: await file('IDENTITY_DOCUMENT', other.id) },
          { role: 'SELFIE', fileId: await file('SELFIE') },
        ],
      }),
    ).rejects.toThrow('documents: fichier introuvable');
    await expect(
      identity({
        documentType: 'PASSPORT',
        documents: [
          { role: 'FRONT', fileId: await file('SELFIE') },
          { role: 'SELFIE', fileId: await file('SELFIE') },
        ],
      }),
    ).rejects.toThrow('documents: le fichier FRONT n’a pas été envoyé pour cet usage');
  });

  it('n’autorise qu’un dossier en attente par personne et par type', async () => {
    await identity();
    await expect(identity()).rejects.toThrow('Un dossier est déjà en cours d’examen.');
    await expect(
      verification.submit(
        applicant.id,
        {
          kind: 'DRIVER_LICENSE',
          documentType: 'INTERNATIONAL_DRIVER_LICENSE',
          documents: [{ role: 'FRONT', fileId: await file('DRIVER_LICENSE') }],
        },
        context,
      ),
    ).resolves.toMatchObject({ status: 'PENDING' });
  });

  it('valide un dossier une seule fois, et jamais par le demandeur lui-même', async () => {
    const request = await identity();
    await expect(verification.approve(applicant.id, request.id, context)).rejects.toThrow(
      'Vous ne pouvez pas examiner votre propre dossier.',
    );

    const approved = await verification.approve(admin.id, request.id, context);
    expect(approved.status).toBe('APPROVED');
    expect(approved.reviewedAt).toBeInstanceOf(Date);
    await expect(
      verification.reject(admin.id, request.id, { reason: 'UNREADABLE' }, context),
    ).rejects.toThrow('Ce dossier a déjà été traité.');

    expect(await verification.isPersonVerified(applicant.id, 'IDENTITY')).toBe(true);
    await expect(identity()).rejects.toThrow('Cette pièce a déjà été vérifiée.');
    expect(await prisma.auditEvent.count({ where: { action: 'verification.approved' } })).toBe(1);
  });

  it('refuse avec un motif, garde l’historique et accepte un nouveau dossier', async () => {
    const first = await identity();
    await expect(
      verification.reject(admin.id, first.id, { reason: 'OTHER', note: '  ' }, context),
    ).rejects.toThrow('note: précisez le motif du refus');

    await verification.reject(
      admin.id,
      first.id,
      { reason: 'SELFIE_MISMATCH', note: 'Le visage n’est pas visible.' },
      context,
    );
    expect(await verification.personStatus(applicant.id, 'IDENTITY')).toMatchObject({
      status: 'REJECTED',
      rejectionReason: 'SELFIE_MISMATCH',
      reviewerNote: 'Le visage n’est pas visible.',
    });

    const second = await identity();
    expect(await prisma.verificationRequest.count({ where: { applicantId: applicant.id } })).toBe(
      2,
    );
    expect((await verification.personStatus(applicant.id, 'IDENTITY')).requestId).toBe(second.id);
  });

  it('considère une pièce validée puis expirée comme à renouveler', async () => {
    const request = await identity();
    await verification.approve(admin.id, request.id, context);
    await prisma.verificationRequest.update({
      where: { id: request.id },
      data: { documentExpiresOn: daysFromToday(-1) },
    });
    expect((await verification.personStatus(applicant.id, 'IDENTITY')).status).toBe('EXPIRED');
    await expect(identity()).resolves.toMatchObject({ status: 'PENDING' });
  });

  it('vérifie une agence : identité du titulaire, RCCM et IFU, puis l’agence passe à « vérifiée »', async () => {
    const { id: agencyId } = await agency();
    const submit = async () =>
      verification.submit(
        applicant.id,
        {
          kind: 'AGENCY',
          agencyId,
          documents: [
            { role: 'RCCM', fileId: await file('AGENCY_DOCUMENT') },
            { role: 'IFU', fileId: await file('AGENCY_DOCUMENT') },
          ],
        },
        context,
      );
    await expect(submit()).rejects.toThrow('Envoyez d’abord votre pièce d’identité de titulaire.');
    const ownerIdentity = await identity();

    const request = await submit();
    await expect(submit()).rejects.toThrow('Un dossier est déjà en cours d’examen.');
    await expect(verification.approve(admin.id, request.id, context)).rejects.toThrow(
      'La pièce d’identité du titulaire doit d’abord être validée.',
    );
    expect(
      (await prisma.verificationRequest.findUniqueOrThrow({ where: { id: request.id } })).status,
    ).toBe('PENDING');

    await verification.approve(admin.id, ownerIdentity.id, context);
    await verification.approve(admin.id, request.id, context);
    expect((await prisma.agency.findUniqueOrThrow({ where: { id: agencyId } })).status).toBe(
      'VERIFIED',
    );
    await expect(submit()).rejects.toThrow('Cette agence a déjà été vérifiée.');
  });

  it('protège les règles en base même sans passer par le service', async () => {
    const request = await identity();
    await expect(
      prisma.verificationRequest.update({
        where: { id: request.id },
        data: { status: 'REJECTED', reviewedAt: new Date() },
      }),
    ).rejects.toThrow(/verification_requests_rejection_check/);
    await expect(
      prisma.verificationRequest.create({
        data: { kind: 'AGENCY', applicantId: applicant.id, documentType: 'PASSPORT' },
      }),
    ).rejects.toThrow(/verification_requests_agency_check/);
    await expect(
      prisma.storedFile.delete({ where: { id: request.documents[0].fileId } }),
    ).rejects.toThrow();
  });
});
