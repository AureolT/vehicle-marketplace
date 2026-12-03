import { Body, Controller, Get, HttpCode, HttpStatus, Post, Put, Query, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { contextOf } from '../auth/auth.controller.js';
import { type AuthenticatedRequest, CurrentUser } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import { PayoutAccountsService } from './payout-accounts.service.js';
import {
  type BeneficiaryQuery,
  beneficiaryQuerySchema,
  codeSentSchema,
  type PayoutAccountInput,
  payoutAccountInputSchema,
  payoutAccountSchema,
  payoutAccountStateSchema,
  payoutListSchema,
} from './payouts.schemas.js';
import { PayoutsService } from './payouts.service.js';

const HOLDER_ONLY =
  'Réservé au propriétaire particulier ou, avec `agencyId`, au titulaire de l’agence : 403 pour un gérant ou un chauffeur, 404 pour qui n’est pas membre.';

@ApiTags('Versements')
@ApiCookieAuth()
@Controller('payouts')
export class PayoutsController {
  constructor(
    private readonly accounts: PayoutAccountsService,
    private readonly payouts: PayoutsService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Lister mes versements',
    description: `${HOLDER_ONLY} Versements (départ confirmé, annulation tardive), du plus récent au plus ancien, avec le détail de la commission, de la retenue et des frais, et les totaux.`,
  })
  @ApiOkResponse({ description: 'Versements', standardSchema: payoutListSchema })
  @ApiErrorResponses(400, 401, 403, 404)
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: beneficiaryQuerySchema }) query: BeneficiaryQuery,
  ) {
    return this.payouts.list(await this.accounts.beneficiaryFor(user, query.agencyId));
  }

  @Get('account')
  @ApiOperation({
    summary: 'Voir mon compte de versement',
    description: `${HOLDER_ONLY} Compte Mobile Money en service (numéro masqué), délai de sécurité et numéro qui recevra le code SMS.`,
  })
  @ApiOkResponse({ description: 'Compte de versement', standardSchema: payoutAccountStateSchema })
  @ApiErrorResponses(400, 401, 403, 404)
  account(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: beneficiaryQuerySchema }) query: BeneficiaryQuery,
  ) {
    return this.accounts.get(user, query.agencyId);
  }

  @Post('account/code')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Recevoir un code pour changer de compte de versement',
    description: `${HOLDER_ONLY} Le code est envoyé par SMS sur le numéro vérifié du compte Dohoun (403 \`PHONE_NOT_VERIFIED\` sinon), jamais sur le numéro saisi. 429 si les codes sont demandés trop souvent.`,
  })
  @ApiOkResponse({ description: 'Code envoyé', standardSchema: codeSentSchema })
  @ApiErrorResponses(400, 401, 403, 404, 429)
  requestCode(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: beneficiaryQuerySchema }) query: BeneficiaryQuery,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.accounts.requestCode(user, query.agencyId, contextOf(request));
  }

  @Put('account')
  @ApiOperation({
    summary: 'Enregistrer mon compte de versement',
    description: `${HOLDER_ONLY} Mobile Money seulement. Exige le code SMS (400 s’il est erroné ou expiré : l’ancien compte reste en place). Un premier compte sert tout de suite ; après un changement, les versements attendent le délai de sécurité (24 h par défaut). Les versements en attente ou à corriger repartent vers ce compte. Le titulaire est prévenu dans l’application et par e-mail.`,
  })
  @ApiOkResponse({ description: 'Compte enregistré', standardSchema: payoutAccountSchema })
  @ApiErrorResponses(400, 401, 403, 404)
  save(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: beneficiaryQuerySchema }) query: BeneficiaryQuery,
    @Body({ schema: payoutAccountInputSchema }) body: PayoutAccountInput,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.accounts.save(user, query.agencyId, body, contextOf(request));
  }
}
