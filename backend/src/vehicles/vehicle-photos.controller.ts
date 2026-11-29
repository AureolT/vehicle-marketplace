import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Res,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser, Public } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import type { UploadedBinary } from '../files/files.service.js';
import { PHOTO_POLICY } from './photo-rules.js';
import {
  idParamSchema,
  type PhotoSizeQuery,
  photoSizeQuerySchema,
  type PhotoView,
  type ReorderPhotos,
  reorderPhotosSchema,
  uploadPhotoSchema,
  vehiclePhotoListSchema,
  vehiclePhotoSchema,
} from './vehicle-photos.schemas.js';
import { VehiclePhotosService } from './vehicle-photos.service.js';

const VehicleIdParam = () =>
  ApiParam({ name: 'id', description: 'Identifiant du véhicule', format: 'uuid' });

const MANAGERS =
  'Réservé au propriétaire du véhicule, ou au titulaire et au gérant de l’agence (404 pour toute autre personne).';

@ApiTags('Véhicules')
@Controller()
export class VehiclePhotosController {
  constructor(private readonly photos: VehiclePhotosService) {}

  @Post('vehicles/:id/photos')
  @ApiCookieAuth()
  @VehicleIdParam()
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'file', maxCount: 1 },
        { name: 'thumbnail', maxCount: 1 },
      ],
      { limits: { fileSize: PHOTO_POLICY.maxBytes, files: 2, fields: 2 } },
    ),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'view'],
      properties: {
        file: { type: 'string', format: 'binary', description: 'JPEG, PNG ou WebP, 8 Mo maximum' },
        view: { type: 'string', enum: ['FRONT', 'BACK', 'SIDE', 'INTERIOR', 'OTHER'] },
        thumbnail: {
          type: 'string',
          format: 'binary',
          description:
            'Facultatif : miniature JPEG produite par le navigateur (300 Ko au plus), servie dans les listes',
        },
      },
    },
  })
  @ApiOperation({
    summary: 'Ajouter une photo à une annonce',
    description: `${MANAGERS} Photo seulement (type vérifié sur le contenu), 8 Mo maximum (413), 15 photos par annonce (409), 60 envois par heure (429). La photo s’ajoute à la fin.`,
  })
  @ApiCreatedResponse({ description: 'Photo ajoutée', standardSchema: vehiclePhotoSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409, 413, 429)
  upload(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: uploadPhotoSchema }) body: { view: PhotoView },
    @UploadedFiles() files: { file?: UploadedBinary[]; thumbnail?: UploadedBinary[] } = {},
  ) {
    return this.photos.upload(user, id, body.view, files.file?.[0], files.thumbnail?.[0]);
  }

  @Get('vehicles/:id/photos')
  @ApiCookieAuth()
  @VehicleIdParam()
  @ApiOperation({ summary: 'Lister les photos d’une annonce', description: MANAGERS })
  @ApiOkResponse({
    description: 'Photos dans l’ordre d’affichage',
    standardSchema: vehiclePhotoListSchema,
  })
  @ApiErrorResponses(400, 401, 403, 404)
  list(@CurrentUser() user: AuthenticatedUser, @Param('id', { schema: idParamSchema }) id: string) {
    return this.photos.list(user, id);
  }

  @Put('vehicles/:id/photos/order')
  @ApiCookieAuth()
  @VehicleIdParam()
  @ApiOperation({
    summary: 'Réordonner les photos d’une annonce',
    description: `${MANAGERS} La première photo devient la photo principale.`,
  })
  @ApiOkResponse({
    description: 'Photos dans le nouvel ordre',
    standardSchema: vehiclePhotoListSchema,
  })
  @ApiErrorResponses(400, 401, 403, 404)
  reorder(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: reorderPhotosSchema }) body: ReorderPhotos,
  ) {
    return this.photos.reorder(user, id, body.photoIds);
  }

  @Delete('vehicles/:id/photos/:photoId')
  @ApiCookieAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @VehicleIdParam()
  @ApiParam({ name: 'photoId', description: 'Identifiant de la photo', format: 'uuid' })
  @ApiOperation({
    summary: 'Retirer une photo d’une annonce',
    description: `${MANAGERS} Refusé (409) si l’annonce est en vérification ou publiée et qu’il lui manquerait alors une vue obligatoire ou des photos.`,
  })
  @ApiNoContentResponse({ description: 'Photo retirée' })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('photoId', { schema: idParamSchema }) photoId: string,
  ) {
    await this.photos.remove(user, id, photoId);
  }

  @Get('vehicle-photos/:photoId')
  @Public()
  @ApiParam({ name: 'photoId', description: 'Identifiant de la photo', format: 'uuid' })
  @ApiProduces('image/jpeg', 'image/png', 'image/webp')
  @ApiOperation({
    summary: 'Afficher une photo d’annonce',
    description:
      'Public, sans session. Seulement pour une annonce publiée (404 sinon). Réponse mise en cache un an : chaque photo a une adresse unique et ne change jamais.',
  })
  @ApiOkResponse({
    description: 'Image',
    content: {
      'image/jpeg': { schema: { type: 'string', format: 'binary' } },
      'image/png': { schema: { type: 'string', format: 'binary' } },
      'image/webp': { schema: { type: 'string', format: 'binary' } },
    },
  })
  @ApiErrorResponses(400, 404)
  async publicPhoto(
    @Param('photoId', { schema: idParamSchema }) photoId: string,
    @Query({ schema: photoSizeQuerySchema }) query: PhotoSizeQuery,
    @Res() response: Response,
  ) {
    const { body, contentType } = await this.photos.publicPhoto(
      photoId,
      query.taille === 'miniature',
    );
    response
      .status(HttpStatus.OK)
      .set({
        'Content-Type': contentType,
        'Content-Length': String(body.length),
        'Cache-Control': `public, max-age=${PHOTO_POLICY.publicCacheSeconds}, immutable`,
        'Cross-Origin-Resource-Policy': 'same-site',
      })
      .end(body);
  }
}
