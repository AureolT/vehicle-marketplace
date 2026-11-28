import { createHash, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedUser, RequestContext } from '../auth/session.service.js';
import type { StoredFile } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RateLimiter } from '../redis/rate-limiter.service.js';
import { FileStorage } from './file-storage.js';
import { detectContentType } from './file-type.js';
import { FILE_POLICY, type FilePurpose } from './files.schemas.js';

const IMAGES_ONLY: FilePurpose[] = ['SELFIE'];

export interface UploadedBinary {
  buffer: Buffer;
  size: number;
}

export const toFileDto = (file: StoredFile) => ({
  id: file.id,
  purpose: file.purpose,
  contentType: file.contentType,
  size: file.size,
  createdAt: file.createdAt,
});

@Injectable()
export class FilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
    private readonly rateLimiter: RateLimiter,
    private readonly audit: AuditService,
  ) {}

  async upload(
    user: AuthenticatedUser,
    purpose: FilePurpose,
    file: UploadedBinary | undefined,
    context: RequestContext,
  ) {
    if (!file || file.size === 0) throw new BadRequestException('file: fichier manquant');
    const contentType = detectContentType(file.buffer);
    if (!contentType) {
      throw new BadRequestException('file: formats acceptés : JPEG, PNG, WebP ou PDF');
    }
    if (IMAGES_ONLY.includes(purpose) && contentType === 'application/pdf') {
      throw new BadRequestException('file: une photo (JPEG, PNG ou WebP) est attendue');
    }
    const { allowed, retryAfterSeconds } = await this.rateLimiter.consume(
      `files:user:${user.id}`,
      FILE_POLICY.maxUploadsPerHour,
      3600,
    );
    if (!allowed) {
      throw new HttpException(
        `Trop de fichiers envoyés. Réessayez dans ${Math.ceil(retryAfterSeconds / 60)} min.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Clé sans nom de fichier d'origine : rien de personnel ni de devinable dans le stockage.
    const storageKey = `private/${user.id}/${randomUUID()}`;
    await this.storage.put(storageKey, file.buffer, contentType);
    const stored = await this.prisma.storedFile.create({
      data: {
        ownerId: user.id,
        purpose,
        contentType,
        size: file.size,
        sha256: createHash('sha256').update(file.buffer).digest('hex'),
        storageKey,
      },
    });
    await this.audit.record({
      action: 'file.uploaded',
      actorId: user.id,
      targetType: 'file',
      targetId: stored.id,
      ...context,
      metadata: { purpose, contentType, size: file.size },
    });
    return toFileDto(stored);
  }

  async get(user: AuthenticatedUser, fileId: string) {
    const file = await this.prisma.storedFile.findFirst({
      where: { id: fileId, ownerId: user.id },
    });
    if (!file) throw new NotFoundException('Fichier introuvable.');
    const url = await this.storage.signedUrl(file.storageKey, FILE_POLICY.signedUrlSeconds);
    return {
      ...toFileDto(file),
      url,
      urlExpiresAt: new Date(Date.now() + FILE_POLICY.signedUrlSeconds * 1000),
    };
  }
}
