import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { contextOf } from '../auth/auth.controller.js';
import { type AuthenticatedRequest, CurrentUser } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import {
  FILE_POLICY,
  fileIdParamSchema,
  type FilePurpose,
  storedFileSchema,
  storedFileWithUrlSchema,
  uploadFileSchema,
} from './files.schemas.js';
import { FilesService, type UploadedBinary } from './files.service.js';

@ApiTags('Fichiers')
@ApiCookieAuth()
@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: FILE_POLICY.maxBytes, files: 1, fields: 2 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'purpose'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'JPEG, PNG, WebP ou PDF, 8 Mo maximum',
        },
        purpose: {
          type: 'string',
          enum: [
            'IDENTITY_DOCUMENT',
            'SELFIE',
            'DRIVER_LICENSE',
            'AGENCY_DOCUMENT',
            'VEHICLE_DOCUMENT',
          ],
        },
      },
    },
  })
  @ApiOperation({
    summary: 'Envoyer un fichier privé',
    description:
      'Pièce justificative stockée en privé. Le type est vérifié sur le contenu du fichier (JPEG, PNG, WebP ou PDF ; photo seulement pour un selfie). 8 Mo maximum (413), 30 envois par heure et par compte (429).',
  })
  @ApiCreatedResponse({ description: 'Fichier enregistré', standardSchema: storedFileSchema })
  @ApiErrorResponses(400, 401, 413, 429)
  upload(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: uploadFileSchema }) body: { purpose: FilePurpose },
    @UploadedFile() file: UploadedBinary | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.files.upload(user, body.purpose, file, contextOf(request));
  }

  @Get(':id')
  @ApiParam({ name: 'id', description: 'Identifiant du fichier', format: 'uuid' })
  @ApiOperation({
    summary: 'Consulter un de mes fichiers',
    description:
      'Renvoie un lien de lecture signé, valable 5 minutes. Réservé au propriétaire du fichier.',
  })
  @ApiOkResponse({
    description: 'Fichier et lien de lecture',
    standardSchema: storedFileWithUrlSchema,
  })
  @ApiErrorResponses(400, 401, 404)
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: fileIdParamSchema }) id: string,
  ) {
    return this.files.get(user, id);
  }
}
