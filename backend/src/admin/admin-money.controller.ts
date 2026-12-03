import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { contextOf } from '../auth/auth.controller.js';
import { type AuthenticatedRequest, CurrentUser, Roles } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import { idParamSchema } from '../vehicles/vehicle-photos.schemas.js';
import {
  adminMoneySchema,
  adminTransferSchema,
  type RetryWaitingInput,
  retryWaitingResultSchema,
  retryWaitingSchema,
  setAsideRefundSchema,
} from './admin-money.schemas.js';
import { AdminMoneyService } from './admin-money.service.js';

@ApiTags('Administration')
@ApiCookieAuth('session')
@Roles('ADMIN')
@Controller('admin')
export class AdminMoneyController {
  constructor(private readonly money: AdminMoneyService) {}

  @Get('money')
  @ApiOperation({
    summary: 'Versements et paiements à traiter',
    description:
      'Rôle requis : ADMIN. Chiffres du jour, virements à corriger (les plus anciens en tête, avec la possibilité de relancer), virements en attente de solde groupés par réseau, paiements mis de côté, soldes négatifs. Numéros masqués.',
  })
  @ApiOkResponse({ description: 'Argent à traiter', standardSchema: adminMoneySchema })
  @ApiErrorResponses(401, 403)
  overview() {
    return this.money.overview();
  }

  @Post('transfers/:id/retry')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Relancer un virement',
    description:
      'Rôle requis : ADMIN. Remet à envoyer un virement à corriger ou en attente, essais à zéro, vers le compte actuel du bénéficiaire. 409 pour un virement reçu, en cours ou peut-être envoyé, ou dont le compte n’a pas été corrigé.',
  })
  @ApiOkResponse({ description: 'Virement relancé', standardSchema: adminTransferSchema })
  @ApiErrorResponses(401, 403, 404, 409)
  retry(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.money.retry(admin, id, contextOf(request));
  }

  @Post('transfers/retry-waiting')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Relancer les virements en attente de solde',
    description:
      'Rôle requis : ADMIN. Après une recharge du solde chez l’agrégateur : tous les virements de ce réseau qui l’attendaient repartent. 409 s’il n’y en a aucun.',
  })
  @ApiOkResponse({ description: 'Virements relancés', standardSchema: retryWaitingResultSchema })
  @ApiErrorResponses(400, 401, 403, 409)
  retryWaiting(
    @CurrentUser() admin: AuthenticatedUser,
    @Body({ schema: retryWaitingSchema }) body: RetryWaitingInput,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.money.retryWaiting(admin, body.network, contextOf(request));
  }

  @Post('payments/:id/refund')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Rembourser un paiement mis de côté',
    description:
      'Rôle requis : ADMIN. Rend en totalité un paiement reçu avec un montant ou une devise inattendus ; le locataire est prévenu. 409 si le paiement n’est pas mis de côté ou déjà remboursé.',
  })
  @ApiOkResponse({ description: 'Remboursement créé', standardSchema: setAsideRefundSchema })
  @ApiErrorResponses(401, 403, 404, 409)
  refund(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.money.refundSetAside(admin, id, contextOf(request));
  }
}
