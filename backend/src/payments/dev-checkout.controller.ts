import {
  Body,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  Post,
  Redirect,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import { z } from 'zod';
import { Public } from '../auth/auth.decorators.js';
import { DevelopmentPaymentProvider } from './development.provider.js';
import { PaymentProvider } from './payment-provider.js';

const decisionSchema = z.object({ result: z.enum(['SUCCEEDED', 'FAILED']) });

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

// Page de paiement par carte du simulateur (développement seulement) : remplace la page de FeexPay.
@ApiTags('Paiements (simulation)')
@Controller('payments/dev/checkout')
export class DevCheckoutController {
  constructor(private readonly provider: PaymentProvider) {}

  private get simulator(): DevelopmentPaymentProvider {
    if (!(this.provider instanceof DevelopmentPaymentProvider)) {
      throw new NotFoundException();
    }
    return this.provider;
  }

  @Get(':reference')
  @Public()
  @ApiParam({ name: 'reference', description: 'Référence du paiement simulé' })
  @ApiOperation({
    summary: 'Page de paiement par carte simulée',
    description:
      'Uniquement avec le fournisseur de paiement « development » (404 sinon) : remplace la page de FeexPay en local.',
  })
  @ApiProduces('text/html')
  @ApiOkResponse({ description: 'Page HTML' })
  @ApiErrorResponses(404)
  @Header('Content-Type', 'text/html; charset=utf-8')
  async page(@Param('reference') reference: string): Promise<string> {
    const checkout = await this.simulator.cardCheckout(reference);
    if (!checkout) throw new NotFoundException();
    const amount = new Intl.NumberFormat('fr-FR').format(checkout.amount);
    return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Paiement par carte (simulation)</title>
<style>body{font-family:system-ui,sans-serif;max-width:28rem;margin:3rem auto;padding:0 1rem;color:#1a1a1a}button{font:inherit;padding:.75rem 1rem;margin:.25rem 0;width:100%;border-radius:.5rem;border:1px solid #999;cursor:pointer}.ok{background:#14532d;color:#fff;border-color:#14532d}</style></head>
<body><p><strong>Simulation de paiement par carte</strong> — aucune carte n'est débitée.</p>
<h1>${amount} FCFA</h1><p>${escape(checkout.description)}</p>
<form method="post"><button class="ok" name="result" value="SUCCEEDED">Payer (carte acceptée)</button><button name="result" value="FAILED">Refuser (carte refusée)</button></form></body></html>`;
  }

  @Post(':reference')
  @Public()
  @Redirect()
  @ApiParam({ name: 'reference', description: 'Référence du paiement simulé' })
  @ApiOperation({
    summary: 'Choisir le résultat d’un paiement par carte simulé',
    description:
      'Uniquement avec le fournisseur « development » : enregistre le résultat choisi puis renvoie vers le site, comme FeexPay.',
  })
  @ApiResponse({ status: 303, description: 'Retour vers le site avec `ref` et `status`' })
  @ApiErrorResponses(400, 404)
  async decide(
    @Param('reference') reference: string,
    @Body({ schema: decisionSchema }) body: z.output<typeof decisionSchema>,
  ) {
    const url = await this.simulator.decideCard(reference, body.result);
    if (!url) throw new NotFoundException();
    return { url, statusCode: 303 };
  }
}
