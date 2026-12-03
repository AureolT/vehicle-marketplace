import {
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  type RawBodyRequest,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Public } from '../auth/auth.decorators.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PaymentJobs } from './payment-jobs.js';
import { InvalidWebhookError, PaymentProvider } from './payment-provider.js';

@ApiTags('Paiements')
@Controller('payments/webhooks')
export class PaymentWebhooksController {
  constructor(
    private readonly provider: PaymentProvider,
    private readonly prisma: PrismaService,
    private readonly jobs: PaymentJobs,
  ) {}

  @Post(':provider')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'provider', description: 'Agrégateur', example: 'feexpay' })
  @ApiOperation({
    summary: 'Recevoir un message de l’agrégateur de paiement',
    description:
      'Appelée par FeexPay quand un paiement ou un virement arrive à son état final. La signature HMAC est vérifiée sur le corps brut (401 sinon) et chaque envoi n’est traité qu’une fois. Le message ne fait que déclencher une vérification : l’état est toujours redemandé à l’agrégateur.',
  })
  @ApiOkResponse({ description: 'Message reçu' })
  @ApiErrorResponses(401, 404)
  async receive(
    @Param('provider') provider: string,
    @Req() request: RawBodyRequest<Request>,
    @Headers() headers: Record<string, string | string[] | undefined>,
  ): Promise<{ received: true }> {
    if (provider !== this.provider.name || provider === 'development') {
      throw new NotFoundException('Agrégateur inconnu.');
    }
    let event;
    try {
      event = this.provider.parseWebhook(request.rawBody ?? Buffer.alloc(0), headers);
    } catch (error) {
      if (error instanceof InvalidWebhookError) throw new UnauthorizedException(error.message);
      throw error;
    }
    if (!event) return { received: true };
    try {
      await this.prisma.paymentWebhookDelivery.create({
        data: {
          provider,
          deliveryId: event.deliveryId,
          event: event.event,
          reference: event.reference,
        },
      });
    } catch (error) {
      // Envoi déjà reçu (nouvelle tentative de l'agrégateur) : rien à refaire.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return { received: true };
      }
      throw error;
    }
    await this.jobs.add('provider-event', { kind: event.kind, reference: event.reference });
    return { received: true };
  }
}
