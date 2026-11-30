import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/auth.decorators.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import {
  listingDetailSchema,
  listingPageSchema,
  type ListingQuoteQuery,
  listingQuoteQuerySchema,
  type ListingSearchQuery,
  listingSearchQuerySchema,
} from './listings.schemas.js';
import { ListingsService } from './listings.service.js';
import { idParamSchema } from './vehicle-photos.schemas.js';

@Public()
@ApiTags('Annonces publiques')
@Controller('listings')
export class ListingsController {
  constructor(private readonly listings: ListingsService) {}

  @Get()
  @ApiOperation({
    summary: 'Rechercher des véhicules',
    description:
      'Public, sans session. Annonces publiées d’une ville, dont le propriétaire est en règle. Avec des dates : seulement les véhicules libres, dont le préavis et les durées de location permettent ces dates, avec le prix total. 20 résultats par page.',
  })
  @ApiOkResponse({ description: 'Page de résultats', standardSchema: listingPageSchema })
  @ApiErrorResponses(400)
  search(@Query({ schema: listingSearchQuerySchema }) query: ListingSearchQuery) {
    return this.listings.search(query);
  }

  @Get(':id')
  @ApiParam({ name: 'id', description: 'Identifiant de l’annonce', format: 'uuid' })
  @ApiOperation({
    summary: 'Consulter une annonce',
    description:
      'Public, sans session. Fiche d’une annonce publiée : photos, caractéristiques, tarifs, propriétaire (prénom et initiale ou nom de l’agence, avec son badge de vérification). Jamais d’immatriculation. Avec des dates : prix total et disponibilité (`available`), ou 400 si le préavis ou les durées de l’annonce ne les permettent pas.',
  })
  @ApiOkResponse({ description: 'Annonce', standardSchema: listingDetailSchema })
  @ApiErrorResponses(400, 404)
  detail(
    @Param('id', { schema: idParamSchema }) id: string,
    @Query({ schema: listingQuoteQuerySchema }) query: ListingQuoteQuery,
  ) {
    return this.listings.detail(id, query);
  }
}
