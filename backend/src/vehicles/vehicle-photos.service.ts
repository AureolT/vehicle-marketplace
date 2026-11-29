import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { FileStorage } from '../files/file-storage.js';
import { detectContentType } from '../files/file-type.js';
import { FILE_POLICY } from '../files/files.schemas.js';
import type { UploadedBinary } from '../files/files.service.js';
import { Prisma, type Vehicle, type VehiclePhoto } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RateLimiter } from '../redis/rate-limiter.service.js';
import { PHOTO_POLICY, photoSetProblem } from './photo-rules.js';
import { VehicleAccess } from './vehicle-access.service.js';
import type { PhotoView } from './vehicle-photos.schemas.js';

export const publicPhotoPath = (photoId: string) => `/api/v1/vehicle-photos/${photoId}`;

const LOCKED_STATUSES: Vehicle['status'][] = ['IN_REVIEW', 'PUBLISHED'];

@Injectable()
export class VehiclePhotosService {
  private readonly logger = new Logger(VehiclePhotosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
    private readonly access: VehicleAccess,
    private readonly rateLimiter: RateLimiter,
  ) {}

  async upload(
    user: AuthenticatedUser,
    vehicleId: string,
    view: PhotoView,
    file: UploadedBinary | undefined,
    thumbnail?: UploadedBinary,
  ) {
    const vehicle = await this.access.requireManager(vehicleId, user.id, { mutation: true });
    if (vehicle.status === 'ARCHIVED') throw new ConflictException('Cette annonce est archivée.');
    if (!file || file.size === 0) throw new BadRequestException('file: fichier manquant');
    const contentType = detectContentType(file.buffer);
    if (!contentType || contentType === 'application/pdf') {
      throw new BadRequestException('file: une photo (JPEG, PNG ou WebP) est attendue');
    }
    // La miniature est produite par le navigateur en JPEG ; elle reste petite pour économiser les données.
    if (thumbnail) {
      if (detectContentType(thumbnail.buffer) !== 'image/jpeg') {
        throw new BadRequestException('thumbnail: une miniature JPEG est attendue');
      }
      if (thumbnail.size > PHOTO_POLICY.maxThumbnailBytes) {
        throw new BadRequestException('thumbnail: 300 Ko au maximum');
      }
    }
    const { allowed, retryAfterSeconds } = await this.rateLimiter.consume(
      `vehicle-photos:user:${user.id}`,
      PHOTO_POLICY.maxUploadsPerHour,
      3600,
    );
    if (!allowed) {
      throw new HttpException(
        `Trop de photos envoyées. Réessayez dans ${Math.ceil(retryAfterSeconds / 60)} min.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const storageKey = `vehicles/${vehicle.id}/${randomUUID()}`;
    const thumbnailStorageKey = thumbnail ? `${storageKey}-miniature` : null;
    await this.storage.put(storageKey, file.buffer, contentType);
    if (thumbnail) await this.storage.put(thumbnailStorageKey!, thumbnail.buffer, 'image/jpeg');
    try {
      const photo = await this.prisma.$transaction(async (tx) => {
        const count = await tx.vehiclePhoto.count({ where: { vehicleId: vehicle.id } });
        if (count >= PHOTO_POLICY.max) {
          throw new ConflictException(`${PHOTO_POLICY.max} photos au maximum par annonce.`);
        }
        return tx.vehiclePhoto.create({
          data: {
            vehicleId: vehicle.id,
            view,
            position: count,
            contentType,
            size: file.size,
            storageKey,
            thumbnailStorageKey,
            thumbnailSize: thumbnail?.size ?? null,
          },
        });
      });
      return this.toDto(vehicle, photo);
    } catch (error) {
      await this.removeObject(storageKey);
      if (thumbnailStorageKey) await this.removeObject(thumbnailStorageKey);
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Une autre photo est en cours d’envoi : réessayez.');
      }
      throw error;
    }
  }

  async list(user: AuthenticatedUser, vehicleId: string) {
    const vehicle = await this.access.requireManager(vehicleId, user.id);
    const photos = await this.prisma.vehiclePhoto.findMany({
      where: { vehicleId },
      orderBy: { position: 'asc' },
    });
    return Promise.all(photos.map((photo) => this.toDto(vehicle, photo)));
  }

  async remove(user: AuthenticatedUser, vehicleId: string, photoId: string): Promise<void> {
    const vehicle = await this.access.requireManager(vehicleId, user.id, { mutation: true });
    const photo = await this.prisma.$transaction(async (tx) => {
      const photos = await tx.vehiclePhoto.findMany({
        where: { vehicleId },
        orderBy: { position: 'asc' },
      });
      const target = photos.find((item) => item.id === photoId);
      if (!target) throw new NotFoundException('Photo introuvable.');
      const remaining = photos.filter((item) => item.id !== photoId);
      if (LOCKED_STATUSES.includes(vehicle.status)) {
        const problem = photoSetProblem(remaining.map((item) => item.view));
        if (problem) {
          throw new ConflictException(
            `Impossible de retirer cette photo d’une annonce en vérification ou publiée (${problem}).`,
          );
        }
      }
      await tx.vehiclePhoto.delete({ where: { id: photoId } });
      await this.renumber(tx, remaining);
      return target;
    });
    await this.removeObject(photo.storageKey);
    if (photo.thumbnailStorageKey) await this.removeObject(photo.thumbnailStorageKey);
  }

  async reorder(user: AuthenticatedUser, vehicleId: string, photoIds: string[]) {
    const vehicle = await this.access.requireManager(vehicleId, user.id, { mutation: true });
    const photos = await this.prisma.$transaction(async (tx) => {
      const current = await tx.vehiclePhoto.findMany({ where: { vehicleId } });
      const sameSet =
        new Set(photoIds).size === photoIds.length &&
        photoIds.length === current.length &&
        current.every((photo) => photoIds.includes(photo.id));
      if (!sameSet) {
        throw new BadRequestException(
          'photoIds: indiquez chaque photo de l’annonce une seule fois',
        );
      }
      const ordered = photoIds.map((id) => current.find((photo) => photo.id === id)!);
      await this.renumber(tx, ordered);
      return tx.vehiclePhoto.findMany({ where: { vehicleId }, orderBy: { position: 'asc' } });
    });
    return Promise.all(photos.map((photo) => this.toDto(vehicle, photo)));
  }

  // Seules les photos d'une annonce publiée sont publiques : un brouillon reste invisible.
  // Une photo plus ancienne, sans miniature, est servie en grand format.
  async publicPhoto(photoId: string, thumbnail = false) {
    const photo = await this.prisma.vehiclePhoto.findFirst({
      where: { id: photoId, vehicle: { status: 'PUBLISHED' } },
    });
    if (!photo) throw new NotFoundException('Photo introuvable.');
    const useThumbnail = thumbnail && photo.thumbnailStorageKey !== null;
    const object = await this.storage.get(
      useThumbnail ? photo.thumbnailStorageKey! : photo.storageKey,
    );
    if (!object) throw new NotFoundException('Photo introuvable.');
    return { body: object.body, contentType: useThumbnail ? 'image/jpeg' : photo.contentType };
  }

  private async renumber(tx: Prisma.TransactionClient, ordered: VehiclePhoto[]) {
    for (const [position, photo] of ordered.entries()) {
      if (photo.position !== position) {
        await tx.vehiclePhoto.update({ where: { id: photo.id }, data: { position } });
      }
    }
  }

  private async toDto(vehicle: Vehicle, photo: VehiclePhoto) {
    return {
      id: photo.id,
      view: photo.view,
      position: photo.position,
      contentType: photo.contentType,
      size: photo.size,
      url:
        vehicle.status === 'PUBLISHED'
          ? publicPhotoPath(photo.id)
          : await this.storage.signedUrl(photo.storageKey, FILE_POLICY.signedUrlSeconds),
      thumbnailUrl:
        vehicle.status === 'PUBLISHED'
          ? `${publicPhotoPath(photo.id)}?taille=miniature`
          : await this.storage.signedUrl(
              photo.thumbnailStorageKey ?? photo.storageKey,
              FILE_POLICY.signedUrlSeconds,
            ),
      createdAt: photo.createdAt,
    };
  }

  private async removeObject(storageKey: string) {
    await this.storage
      .delete(storageKey)
      .catch((error: Error) =>
        this.logger.warn(`Fichier ${storageKey} non supprimé du stockage : ${error.message}`),
      );
  }
}
