import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { contextOf } from '../auth/auth.controller.js';
import { type AuthenticatedRequest, CurrentUser, Roles } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import type { UploadedBinary } from '../files/files.service.js';
import { FILE_POLICY } from '../files/files.schemas.js';
import { idParamSchema } from '../vehicles/vehicle-photos.schemas.js';
import { DisputeDecisionsService } from './dispute-decisions.service.js';
import { DISPUTE_POLICY, PARTY_REASONS } from './dispute-rules.js';
import {
  bookingDisputesSchema,
  type DecisionInputBody,
  decisionInputSchema,
  decisionPreviewInputSchema,
  decisionPreviewSchema,
  disputeDossierSchema,
  type DisputeListQuery,
  disputeListQuerySchema,
  type DisputeMessageInput,
  disputeMessageInputSchema,
  disputePageSchema,
  disputeSchema,
  type OpenDispute,
  openDisputeSchema,
} from './disputes.schemas.js';
import { DisputesService } from './disputes.service.js';

const PARTIES =
  'Parties de la réservation : le locataire, le propriétaire, le titulaire ou un gérant de l’agence (404 pour les autres comptes, chauffeur compris).';
const FILES = {
  type: 'array',
  items: { type: 'string', format: 'binary' },
  maxItems: DISPUTE_POLICY.maxFiles,
  description: 'Jusqu’à 5 photos (JPEG, PNG, WebP) ou PDF, 8 Mo chacun',
} as const;
const uploads = () =>
  UseInterceptors(
    FilesInterceptor('files', DISPUTE_POLICY.maxFiles, {
      limits: { fileSize: FILE_POLICY.maxBytes, files: DISPUTE_POLICY.maxFiles, fields: 3 },
    }),
  );

@ApiTags('Litiges')
@ApiCookieAuth('session')
@Controller()
export class DisputesController {
  constructor(private readonly disputes: DisputesService) {}

  @Get('bookings/:id/disputes')
  @ApiParam({ name: 'id', format: 'uuid', description: 'Réservation' })
  @ApiOperation({
    summary: 'Litiges d’une réservation',
    description: `${PARTIES} Litiges du plus récent au plus ancien, avec leurs messages, et les motifs que ce compte peut choisir pour en ouvrir un.`,
  })
  @ApiOkResponse({ description: 'Litiges', standardSchema: bookingDisputesSchema })
  @ApiErrorResponses(401, 404)
  forBooking(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
  ) {
    return this.disputes.forBooking(user, id);
  }

  @Post('bookings/:id/disputes')
  @uploads()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['reason', 'description'],
      properties: {
        reason: { type: 'string', enum: [...PARTY_REASONS] },
        description: { type: 'string', maxLength: 2000 },
        files: FILES,
      },
    },
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Réservation' })
  @ApiOperation({
    summary: 'Ouvrir un litige',
    description: `${PARTIES} Pendant la location ou jusqu’à 7 jours après sa fin (réglage \`DISPUTE_WINDOW_DAYS\`) ; le loueur signale un locataire absent (\`RENTER_NO_SHOW\`) après l’heure du départ d’une réservation confirmée. Un seul litige ouvert par réservation (409 \`DISPUTE_ALREADY_OPEN\`). Un litige du locataire fait attendre les versements pas encore partis. 30 messages par heure (429).`,
  })
  @ApiOkResponse({ description: 'Litige ouvert', standardSchema: disputeSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409, 413, 429)
  open(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: openDisputeSchema }) body: OpenDispute,
    @UploadedFiles() files: UploadedBinary[] | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.disputes.open(user, id, body, files ?? [], contextOf(request));
  }

  @Get('disputes/:id')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Lire un litige',
    description: `${PARTIES} L’opératrice (rôle ADMIN) lit tous les litiges. Liens des pièces signés, valables 5 minutes.`,
  })
  @ApiOkResponse({ description: 'Litige', standardSchema: disputeSchema })
  @ApiErrorResponses(401, 404)
  read(@CurrentUser() user: AuthenticatedUser, @Param('id', { schema: idParamSchema }) id: string) {
    return this.disputes.read(user, id);
  }

  @Post('disputes/:id/messages')
  @HttpCode(HttpStatus.OK)
  @uploads()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['body'],
      properties: { body: { type: 'string', maxLength: 2000 }, files: FILES },
    },
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Écrire dans un litige',
    description: `${PARTIES} Et l’opératrice. Tant que le litige est ouvert (409 \`DISPUTE_CLOSED\` ensuite). La première réponse de l’autre partie met le litige en analyse ; les autres participants sont prévenus. 30 messages par heure (429).`,
  })
  @ApiOkResponse({ description: 'Litige', standardSchema: disputeSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409, 413, 429)
  write(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: disputeMessageInputSchema }) body: DisputeMessageInput,
    @UploadedFiles() files: UploadedBinary[] | undefined,
  ) {
    return this.disputes.write(user, id, body, files ?? []);
  }

  @Post('disputes/:id/withdraw')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Retirer un litige',
    description:
      'Par le côté qui l’a ouvert (403 sinon), avant la décision (409 ensuite). Les versements retenus repartent. Le locataire qui retire accepte la retenue contestée ; le loueur ne retire pas un litige qui porte une retenue contestée (409).',
  })
  @ApiOkResponse({ description: 'Litige retiré', standardSchema: disputeSchema })
  @ApiErrorResponses(401, 403, 404, 409)
  withdraw(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.disputes.withdraw(user, id, contextOf(request));
  }
}

@ApiTags('Administration')
@ApiCookieAuth('session')
@Roles('ADMIN')
@Controller('admin/disputes')
export class AdminDisputesController {
  constructor(private readonly decisions: DisputeDecisionsService) {}

  @Get()
  @ApiOperation({
    summary: 'File des litiges',
    description:
      'Rôle requis : ADMIN. Litiges ouverts par date de décision visée (`state=open`), ou tranchés et retirés, les plus récents en tête (`state=closed`). 20 par page.',
  })
  @ApiOkResponse({ description: 'Litiges', standardSchema: disputePageSchema })
  @ApiErrorResponses(400, 401, 403)
  list(@Query({ schema: disputeListQuerySchema }) query: DisputeListQuery) {
    return this.decisions.list(query);
  }

  @Get(':id')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Dossier d’un litige',
    description:
      'Rôle requis : ADMIN. Litige et échanges, réservation, contrat, états des lieux avec leurs photos (liens signés, 5 minutes), paiements, virements, historique, et les limites de la décision.',
  })
  @ApiOkResponse({ description: 'Dossier', standardSchema: disputeDossierSchema })
  @ApiErrorResponses(401, 403, 404)
  dossier(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
  ) {
    return this.decisions.dossier(admin, id);
  }

  @Post(':id/preview')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Aperçu d’une décision',
    description:
      'Rôle requis : ADMIN. Ce que la décision verserait et rendrait, sans rien enregistrer. 400 au-delà des limites.',
  })
  @ApiOkResponse({ description: 'Montants', standardSchema: decisionPreviewSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  preview(
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: decisionPreviewInputSchema })
    body: Omit<DecisionInputBody, 'decision'>,
  ) {
    return this.decisions.preview(id, body);
  }

  @Post(':id/decision')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Trancher un litige',
    description:
      'Rôle requis : ADMIN. Part de la caution versée au loueur (le reste rendu au locataire), remboursement au locataire sur le prix (commission rendue sur cette part, versement retenu réduit ou dette du loueur), explication obligatoire. Locataire absent : la réservation est annulée et le reste du prix versé au loueur. Une seule décision (409 `DISPUTE_CLOSED`).',
  })
  @ApiOkResponse({ description: 'Dossier après la décision', standardSchema: disputeDossierSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  decide(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: decisionInputSchema }) body: DecisionInputBody,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.decisions.decide(admin, id, body, contextOf(request));
  }
}
