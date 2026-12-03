import { Controller, Get, Header, Param, StreamableFile } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import { idParamSchema } from '../vehicles/vehicle-photos.schemas.js';
import { contractSchema } from './contracts.schemas.js';
import { ContractsService } from './contracts.service.js';

const PARTIES =
  'Réservé aux parties de la réservation : locataire, propriétaire, titulaire et gérants de l’agence, chauffeur affecté (404 pour toute autre personne). Le chauffeur ne voit aucun montant.';

const BookingIdParam = () =>
  ApiParam({ name: 'id', description: 'Identifiant de la réservation', format: 'uuid' });

@ApiTags('Contrats et états des lieux')
@ApiCookieAuth()
@Controller('bookings')
export class ContractsController {
  constructor(private readonly contracts: ContractsService) {}

  @Get(':id/contract')
  @BookingIdParam()
  @ApiOperation({
    summary: 'Consulter le contrat de location',
    description: `${PARTIES} Avant le paiement (demande en attente ou acceptée), projet de contrat (\`DRAFT\`, pas pour le chauffeur) ; à partir du paiement, contrat figé (\`ACCEPTED\`) avec son empreinte SHA-256, même si la réservation est ensuite annulée. 409 \`CONTRACT_UNAVAILABLE\` pour une réservation refusée, expirée ou annulée sans paiement.`,
  })
  @ApiOkResponse({ description: 'Contrat', standardSchema: contractSchema })
  @ApiErrorResponses(400, 401, 404, 409)
  view(@CurrentUser() user: AuthenticatedUser, @Param('id', { schema: idParamSchema }) id: string) {
    return this.contracts.view(user.id, id);
  }

  @Get(':id/contract/pdf')
  @BookingIdParam()
  @Header('Cache-Control', 'private, no-store')
  @ApiProduces('application/pdf')
  @ApiOperation({
    summary: 'Télécharger le contrat en PDF',
    description: `${PARTIES} PDF produit à partir du contrat figé (ou du projet avant le paiement). Chaque téléchargement est inscrit au journal d’audit.`,
  })
  @ApiOkResponse({ description: 'Contrat en PDF' })
  @ApiErrorResponses(400, 401, 404, 409)
  async pdf(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
  ) {
    const { file, filename } = await this.contracts.pdf(user.id, id);
    return new StreamableFile(file, {
      type: 'application/pdf',
      disposition: `attachment; filename="${filename}"`,
      length: file.length,
    });
  }
}
