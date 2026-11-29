import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/auth.decorators.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import { cityListSchema, type CityQuery, cityQuerySchema } from './cities.schemas.js';
import { CitiesService } from './cities.service.js';

@Public()
@ApiTags('Villes')
@Controller('cities')
export class CitiesController {
  constructor(private readonly cities: CitiesService) {}

  @Get()
  @ApiOperation({
    summary: 'Lister les villes proposées',
    description:
      'Public, sans session. Villes actives d’un pays, dans l’ordre de présentation (les plus demandées d’abord).',
  })
  @ApiOkResponse({ description: 'Villes', standardSchema: cityListSchema })
  @ApiErrorResponses(400)
  list(@Query({ schema: cityQuerySchema }) query: CityQuery) {
    return this.cities.list(query.country);
  }
}
