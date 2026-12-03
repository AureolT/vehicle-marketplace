import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { contextOf } from '../auth/auth.controller.js';
import { type AuthenticatedRequest, CurrentUser } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import { idParamSchema } from '../vehicles/vehicle-photos.schemas.js';
import { refundListSchema, type RefundNetwork, refundNetworkSchema } from './payments.schemas.js';
import { RefundsService } from './refunds.service.js';

@ApiTags('Paiements')
@ApiCookieAuth()
@Controller('bookings/mine/:id/refunds')
export class RefundsController {
  constructor(private readonly refunds: RefundsService) {}

  @Get()
  @ApiParam({ name: 'id', description: 'Identifiant de la réservation', format: 'uuid' })
  @ApiOperation({
    summary: 'Suivre mes remboursements',
    description:
      'Réservée au locataire (404 sinon). Virements de remboursement de la réservation (annulation, paiement en trop), avec leur état.',
  })
  @ApiOkResponse({ description: 'Remboursements', standardSchema: refundListSchema })
  @ApiErrorResponses(400, 401, 404)
  list(@CurrentUser() user: AuthenticatedUser, @Param('id', { schema: idParamSchema }) id: string) {
    return this.refunds.list(user.id, id);
  }

  @Post('network')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', description: 'Identifiant de la réservation', format: 'uuid' })
  @ApiOperation({
    summary: 'Choisir le réseau de mon remboursement',
    description:
      'Réservée au locataire (404 sinon). Pour un paiement par carte, ou un remboursement refusé par l’opérateur : le remboursement repart vers le numéro vérifié du compte, sur le réseau choisi. 409 si le numéro du compte n’est pas vérifié (`PHONE_NOT_VERIFIED`) ou si aucun remboursement n’attend de réseau (`REFUND_NOTHING_TO_FIX`).',
  })
  @ApiOkResponse({ description: 'Remboursements', standardSchema: refundListSchema })
  @ApiErrorResponses(400, 401, 404, 409)
  chooseNetwork(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: refundNetworkSchema }) body: RefundNetwork,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.refunds.chooseNetwork(user, id, body.network, contextOf(request));
  }
}
