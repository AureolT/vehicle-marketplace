import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import {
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
import { idParamSchema } from '../vehicles/vehicle-photos.schemas.js';
import {
  paymentIdParamSchema,
  paymentOptionsSchema,
  paymentSchema,
  type StartPayment,
  startPaymentSchema,
} from './payments.schemas.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('Paiements')
@ApiCookieAuth()
@Controller('bookings/mine/:id')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('payment')
  @ApiParam({ name: 'id', description: 'Identifiant de la réservation', format: 'uuid' })
  @ApiOperation({
    summary: 'Voir comment payer ma réservation',
    description:
      'Réservée au locataire (404 sinon). Montants par moyen de paiement (Mobile Money : frais ajoutés seulement s’ils sont à la charge du locataire ; carte : FeexPay ajoute ses frais sur sa page), date limite, numéro vérifié proposé par défaut et dernière tentative. `payable` est faux si la réservation n’attend pas de paiement, si le délai est passé ou si une tentative est en cours.',
  })
  @ApiOkResponse({ description: 'Moyens de paiement', standardSchema: paymentOptionsSchema })
  @ApiErrorResponses(400, 401, 404)
  options(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
  ) {
    return this.payments.options(user, id);
  }

  @Post('payments')
  @ApiParam({ name: 'id', description: 'Identifiant de la réservation', format: 'uuid' })
  @ApiOperation({
    summary: 'Payer ma réservation',
    description: [
      'Réservée au locataire (404 sinon). Lance le paiement du prix et de la caution : Mobile Money (le locataire valide sur son téléphone) ou carte (`paymentUrl` : page de paiement de FeexPay). La tentative est en attente (`PENDING`) jusqu’à la réponse de l’agrégateur ; suivre son état avec la route suivante. Une tentative déjà en cours est rendue telle quelle.',
      '409 : réservation déjà payée ou qui n’attend pas de paiement (`PAYMENT_NOT_PAYABLE`), délai de paiement passé (`PAYMENT_DEADLINE_PASSED`).',
      '422 : carte non activée, ou montant au-dessus du plafond Mobile Money (`PAYMENT_METHOD_UNAVAILABLE`).',
      '400 : numéro refusé par l’opérateur (`PAYMENT_PHONE_REFUSED`). 503 : agrégateur indisponible (`PAYMENT_PROVIDER_UNAVAILABLE`).',
    ].join('\n\n'),
  })
  @ApiCreatedResponse({ description: 'Tentative de paiement', standardSchema: paymentSchema })
  @ApiErrorResponses(400, 401, 404, 409, 422, 503)
  start(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: startPaymentSchema }) body: StartPayment,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.payments.start(user, id, body, contextOf(request));
  }

  @Get('payments/:paymentId')
  @ApiParam({ name: 'id', description: 'Identifiant de la réservation', format: 'uuid' })
  @ApiParam({ name: 'paymentId', description: 'Identifiant de la tentative', format: 'uuid' })
  @ApiOperation({
    summary: 'Suivre un paiement',
    description:
      'Réservée au locataire (404 sinon). Tant que la tentative est en attente, l’état est redemandé à l’agrégateur (au plus toutes les 5 secondes) : à interroger toutes les quelques secondes depuis la page d’attente.',
  })
  @ApiOkResponse({ description: 'Tentative de paiement', standardSchema: paymentSchema })
  @ApiErrorResponses(400, 401, 404)
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('paymentId', { schema: paymentIdParamSchema }) paymentId: string,
  ) {
    return this.payments.findOne(user, id, paymentId);
  }
}
