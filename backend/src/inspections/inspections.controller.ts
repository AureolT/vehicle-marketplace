import {
  applyDecorators,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';
import { contextOf } from '../auth/auth.controller.js';
import { type AuthenticatedRequest, CurrentUser } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import type { UploadedBinary } from '../files/files.service.js';
import { FILE_POLICY } from '../files/files.schemas.js';
import type { InspectionFileKind } from '../generated/prisma/client.js';
import { idParamSchema } from '../vehicles/vehicle-photos.schemas.js';
import {
  type Contest,
  contestSchema,
  type Difference,
  differenceSchema,
  inspectionKindParamSchema,
  type InspectionKindParam,
  type InspectionReadings,
  inspectionReadingsSchema,
  inspectionStateSchema,
  type NewDamage,
  newDamageSchema,
  type SignInspection,
  signInspectionSchema,
  uploadInspectionFileSchema,
} from './inspections.schemas.js';
import { InspectionsService } from './inspections.service.js';

const PARTIES =
  'Parties de la réservation seulement (404 sinon). Rempli par le propriétaire, le titulaire ou un gérant de l’agence, ou le chauffeur affecté (403 pour le locataire) ; signé par le locataire.';
const EDIT = `${PARTIES} Possible tant que l’état des lieux est en saisie (409 une fois envoyé : le rouvrir) et pendant sa période (409 \`INSPECTION_CLOSED\`) : de la veille du départ à la fin du dernier jour pour le départ ; du démarrage de la location jusqu’à 48 h après la fin pour le retour.`;

const codeSentSchema = z
  .object({ message: z.string(), expiresAt: z.iso.datetime() })
  .meta({ id: 'InspectionCodeSent' });

const Params = () =>
  applyDecorators(
    ApiParam({ name: 'id', description: 'Identifiant de la réservation', format: 'uuid' }),
    ApiParam({
      name: 'kind',
      enum: ['departure', 'return'],
      description: 'État des lieux de départ ou de retour',
    }),
  );

@ApiTags('Contrats et états des lieux')
@ApiCookieAuth()
@Controller('bookings/:id/inspections/:kind')
export class InspectionsController {
  constructor(private readonly inspections: InspectionsService) {}

  @Get()
  @Params()
  @ApiOperation({
    summary: 'Consulter un état des lieux',
    description: `${PARTIES} Le locataire ne le voit qu’une fois envoyé. Photos avec liens de lecture signés (5 minutes), heure de réception, vues obligatoires manquantes, historique des différences et réouvertures, et ce que le compte peut faire maintenant.`,
  })
  @ApiOkResponse({ description: 'État des lieux', standardSchema: inspectionStateSchema })
  @ApiErrorResponses(400, 401, 404)
  state(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('kind', { schema: inspectionKindParamSchema }) kind: InspectionKindParam,
  ) {
    return this.inspections.state(user, id, kind);
  }

  @Put()
  @Params()
  @ApiOperation({
    summary: 'Enregistrer les relevés',
    description: `${EDIT} Kilométrage, carburant, propreté, équipements présents, remarque ; au retour, retenue demandée sur la caution (montant au plus la caution, motif, explication ; 400 sinon). Seuls les champs envoyés changent.`,
  })
  @ApiOkResponse({ description: 'État des lieux', standardSchema: inspectionStateSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  saveReadings(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('kind', { schema: inspectionKindParamSchema }) kind: InspectionKindParam,
    @Body({ schema: inspectionReadingsSchema }) body: InspectionReadings,
  ) {
    return this.inspections.saveReadings(user, id, kind, body);
  }

  @Post('files')
  @Params()
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: FILE_POLICY.maxBytes, files: 1, fields: 2 } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'kind'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'JPEG, PNG ou WebP (PDF pour un justificatif), 8 Mo maximum',
        },
        kind: {
          type: 'string',
          enum: [
            'FRONT',
            'BACK',
            'LEFT',
            'RIGHT',
            'DASHBOARD',
            'INTERIOR_FRONT',
            'INTERIOR_BACK',
            'TRUNK',
            'EXTRA',
            'DAMAGE',
            'RETENTION_PROOF',
          ],
        },
        damageId: { type: 'string', format: 'uuid', description: 'Pour la photo d’un dégât' },
      },
    },
  })
  @ApiOperation({
    summary: 'Ajouter une photo',
    description: `${EDIT} Type vérifié sur le contenu, 8 Mo maximum (413), horodatée par le serveur. Une vue obligatoire déjà prise est remplacée. 12 photos en plus et 3 par dégât au maximum (409), 120 envois par heure (429).`,
  })
  @ApiOkResponse({ description: 'État des lieux', standardSchema: inspectionStateSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409, 413, 429)
  addFile(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('kind', { schema: inspectionKindParamSchema }) kind: InspectionKindParam,
    @Body({ schema: uploadInspectionFileSchema })
    body: { kind: InspectionFileKind; damageId?: string },
    @UploadedFile() file: UploadedBinary | undefined,
  ) {
    return this.inspections.addFile(user, id, kind, body, file);
  }

  @Delete('files/:fileId')
  @Params()
  @ApiParam({ name: 'fileId', format: 'uuid' })
  @ApiOperation({ summary: 'Retirer une photo', description: EDIT })
  @ApiOkResponse({ description: 'État des lieux', standardSchema: inspectionStateSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  removeFile(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('kind', { schema: inspectionKindParamSchema }) kind: InspectionKindParam,
    @Param('fileId', { schema: idParamSchema }) fileId: string,
  ) {
    return this.inspections.removeFile(user, id, kind, fileId);
  }

  @Post('damages')
  @Params()
  @ApiOperation({
    summary: 'Ajouter un dégât',
    description: `${EDIT} Zone et description ; sa photo s’ajoute ensuite (\`kind=DAMAGE\`). 20 dégâts au maximum.`,
  })
  @ApiOkResponse({ description: 'État des lieux', standardSchema: inspectionStateSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  addDamage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('kind', { schema: inspectionKindParamSchema }) kind: InspectionKindParam,
    @Body({ schema: newDamageSchema }) body: NewDamage,
  ) {
    return this.inspections.addDamage(user, id, kind, body);
  }

  @Delete('damages/:damageId')
  @Params()
  @ApiParam({ name: 'damageId', format: 'uuid' })
  @ApiOperation({ summary: 'Retirer un dégât et ses photos', description: EDIT })
  @ApiOkResponse({ description: 'État des lieux', standardSchema: inspectionStateSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  removeDamage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('kind', { schema: inspectionKindParamSchema }) kind: InspectionKindParam,
    @Param('damageId', { schema: idParamSchema }) damageId: string,
  ) {
    return this.inspections.removeDamage(user, id, kind, damageId);
  }

  @Post('submit')
  @HttpCode(HttpStatus.OK)
  @Params()
  @ApiOperation({
    summary: 'Envoyer pour signature',
    description: `${EDIT} Vaut la signature du loueur. Exige les 8 vues, le kilométrage, le carburant, la propreté et une photo par dégât, et au retour un kilométrage au moins égal à celui du départ (422 \`INSPECTION_INCOMPLETE\`, le message dit ce qui manque). La version augmente ; le locataire est prévenu. Au retour, il a 48 h pour répondre, puis l’état des lieux est accepté tacitement.`,
  })
  @ApiOkResponse({ description: 'État des lieux envoyé', standardSchema: inspectionStateSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409, 422)
  submit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('kind', { schema: inspectionKindParamSchema }) kind: InspectionKindParam,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.inspections.submit(user, id, kind, contextOf(request));
  }

  @Post('reopen')
  @HttpCode(HttpStatus.OK)
  @Params()
  @ApiOperation({
    summary: 'Rouvrir pour corriger',
    description: `${PARTIES} Un état des lieux envoyé et pas encore signé repasse en saisie ; le locataire est prévenu (409 sinon).`,
  })
  @ApiOkResponse({ description: 'État des lieux', standardSchema: inspectionStateSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  reopen(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('kind', { schema: inspectionKindParamSchema }) kind: InspectionKindParam,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.inspections.reopen(user, id, kind, contextOf(request));
  }

  @Post('signature-code')
  @HttpCode(HttpStatus.OK)
  @Params()
  @ApiOperation({
    summary: 'Envoyer un code de signature au locataire',
    description: `${PARTIES} Pour un locataire qui signe sur le téléphone du loueur : code SMS à 6 chiffres envoyé à son numéro vérifié, valable 10 minutes. 409 si rien n’attend sa signature, ou sans numéro vérifié (\`PHONE_NOT_VERIFIED\`) ; 429 au-delà des limites des codes.`,
  })
  @ApiOkResponse({ description: 'Code envoyé', standardSchema: codeSentSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409, 429)
  requestCode(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('kind', { schema: inspectionKindParamSchema }) kind: InspectionKindParam,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.inspections.requestCode(user, id, kind, contextOf(request));
  }

  @Post('sign')
  @HttpCode(HttpStatus.OK)
  @Params()
  @ApiOperation({
    summary: 'Signer l’état des lieux',
    description: `${PARTIES} Le locataire signe depuis son compte ; le loueur peut faire signer avec le code reçu par le locataire (\`code\`, 400 s’il manque ou est faux). \`version\` est celle relue (409 \`INSPECTION_CHANGED\` si elle a changé). Au départ : la location passe En cours et le versement au loueur est créé, une seule fois. Au retour (accepter, avec ou sans retenue, avant le délai de réponse, 409 après) : la location est Terminée, la caution moins la retenue est remboursée et la retenue versée au loueur sans commission.`,
  })
  @ApiOkResponse({ description: 'État des lieux signé', standardSchema: inspectionStateSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409, 429)
  sign(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('kind', { schema: inspectionKindParamSchema }) kind: InspectionKindParam,
    @Body({ schema: signInspectionSchema }) body: SignInspection,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.inspections.sign(user, id, kind, body, contextOf(request));
  }

  @Post('difference')
  @HttpCode(HttpStatus.OK)
  @Params()
  @ApiOperation({
    summary: 'Signaler une différence',
    description: `${PARTIES} Départ seulement (409 au retour : accepter ou contester). Réservé au locataire (403 sinon) : commentaire obligatoire ; l’état des lieux revient en saisie et le loueur est prévenu. Rien ne démarre.`,
  })
  @ApiOkResponse({ description: 'État des lieux', standardSchema: inspectionStateSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  reportDifference(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('kind', { schema: inspectionKindParamSchema }) kind: InspectionKindParam,
    @Body({ schema: differenceSchema }) body: Difference,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.inspections.reportDifference(user, id, kind, body, contextOf(request));
  }

  @Post('contest')
  @HttpCode(HttpStatus.OK)
  @Params()
  @ApiOperation({
    summary: 'Contester la retenue',
    description: `${PARTIES} Retour seulement (404 au départ), réservé au locataire depuis son compte (403 sinon), avant le délai de réponse (409 après), quand une retenue est demandée (409 sinon). Explication obligatoire. La location est Terminée, la part non contestée de la caution remboursée tout de suite ; la retenue reste conservée par la plateforme jusqu’au litige.`,
  })
  @ApiOkResponse({ description: 'Retenue contestée', standardSchema: inspectionStateSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  contest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('kind', { schema: inspectionKindParamSchema }) kind: InspectionKindParam,
    @Body({ schema: contestSchema }) body: Contest,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.inspections.contest(user, id, kind, body, contextOf(request));
  }
}
