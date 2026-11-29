import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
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
import { idParamSchema } from './vehicle-photos.schemas.js';
import {
  type CreateVehicle,
  createVehicleSchema,
  type SubmitVehicle,
  submitVehicleSchema,
  type UpdateVehicle,
  updateVehicleSchema,
  vehicleDocumentsSchema,
  vehicleListSchema,
  vehicleSchema,
} from './vehicles.schemas.js';
import { VehiclesService } from './vehicles.service.js';

const VehicleIdParam = () =>
  ApiParam({ name: 'id', description: 'Identifiant du véhicule', format: 'uuid' });

const MANAGERS =
  'Réservé au propriétaire du véhicule, ou au titulaire et au gérant de l’agence (404 pour toute autre personne, 403 si l’agence est suspendue).';

@ApiTags('Véhicules')
@ApiCookieAuth()
@Controller()
export class VehiclesController {
  constructor(private readonly vehicles: VehiclesService) {}

  @Post('vehicles')
  @ApiOperation({
    summary: 'Créer une annonce',
    description:
      'Crée un brouillon. Sans `agencyId` : véhicule du compte connecté, qui doit avoir le rôle propriétaire (403 avec `code: OWNER_ROLE_REQUIRED` sinon). Avec `agencyId` : titulaire ou gérant de l’agence. 409 si l’immatriculation est déjà proposée dans une annonce active.',
  })
  @ApiCreatedResponse({ description: 'Brouillon créé', standardSchema: vehicleSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: createVehicleSchema }) body: CreateVehicle,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.vehicles.create(user, body, contextOf(request));
  }

  @Get('vehicles/mine')
  @ApiOperation({
    summary: 'Lister mes véhicules',
    description:
      'Véhicules du compte connecté en tant que propriétaire particulier, du plus récent au plus ancien.',
  })
  @ApiOkResponse({ description: 'Véhicules', standardSchema: vehicleListSchema })
  @ApiErrorResponses(401)
  listMine(@CurrentUser() user: AuthenticatedUser) {
    return this.vehicles.listMine(user);
  }

  @Get('agencies/:id/vehicles')
  @ApiParam({ name: 'id', description: 'Identifiant de l’agence', format: 'uuid' })
  @ApiOperation({
    summary: 'Lister les véhicules d’une agence',
    description: 'Rôle d’agence requis : titulaire ou gérant.',
  })
  @ApiOkResponse({ description: 'Véhicules de l’agence', standardSchema: vehicleListSchema })
  @ApiErrorResponses(400, 401, 403, 404)
  listForAgency(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
  ) {
    return this.vehicles.listForAgency(user, id);
  }

  @Get('vehicles/:id')
  @VehicleIdParam()
  @ApiOperation({ summary: 'Consulter une de mes annonces', description: MANAGERS })
  @ApiOkResponse({ description: 'Annonce', standardSchema: vehicleSchema })
  @ApiErrorResponses(400, 401, 403, 404)
  get(@CurrentUser() user: AuthenticatedUser, @Param('id', { schema: idParamSchema }) id: string) {
    return this.vehicles.get(user, id);
  }

  @Patch('vehicles/:id')
  @VehicleIdParam()
  @ApiOperation({
    summary: 'Modifier une annonce',
    description: `${MANAGERS} Prix, description et caractéristiques se modifient librement ; une nouvelle immatriculation renvoie une annonce publiée ou suspendue en brouillon, à renvoyer avec des documents à jour. 409 pour une annonce archivée ou une immatriculation déjà proposée.`,
  })
  @ApiOkResponse({ description: 'Annonce modifiée', standardSchema: vehicleSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: updateVehicleSchema }) body: UpdateVehicle,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.vehicles.update(user, id, body, contextOf(request));
  }

  @Post('vehicles/:id/submit')
  @HttpCode(HttpStatus.OK)
  @VehicleIdParam()
  @ApiOperation({
    summary: 'Envoyer une annonce pour vérification',
    description: `${MANAGERS} Brouillon seulement (409 sinon). Joint les documents du véhicule (carte grise, assurance, visite technique, procuration si la carte grise est à un autre nom), envoyés au préalable par \`POST /files\` avec l’usage VEHICLE_DOCUMENT, et leurs dates d’expiration (400 si un document manque ou est expiré). Exige un propriétaire à l’identité vérifiée (403, \`code: IDENTITY_NOT_VERIFIED\`) ou une agence vérifiée (403, \`code: AGENCY_NOT_VERIFIED\`), et les photos de l’avant, de l’arrière, d’un côté et de l’intérieur (403, \`code: VEHICLE_INCOMPLETE\`). L’annonce est publiée quand l’administration valide les documents, et revient en brouillon s’ils sont refusés.`,
  })
  @ApiOkResponse({ description: 'Annonce en vérification', standardSchema: vehicleSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  submit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: submitVehicleSchema }) body: SubmitVehicle,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.vehicles.submit(user, id, body, contextOf(request));
  }

  @Get('vehicles/:id/documents')
  @VehicleIdParam()
  @ApiOperation({
    summary: 'Consulter les documents en vigueur d’une annonce',
    description: `${MANAGERS} Dates d’expiration de l’assurance et de la visite technique validées, et renouvellement en attente d’examen.`,
  })
  @ApiOkResponse({ description: 'Documents en vigueur', standardSchema: vehicleDocumentsSchema })
  @ApiErrorResponses(400, 401, 403, 404)
  documents(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
  ) {
    return this.vehicles.documents(user, id);
  }

  @Post('vehicles/:id/documents')
  @HttpCode(HttpStatus.OK)
  @VehicleIdParam()
  @ApiOperation({
    summary: 'Renouveler les documents d’une annonce publiée ou suspendue',
    description: `${MANAGERS} Mêmes documents et dates que pour l’envoi en vérification. L’annonce garde son statut pendant l’examen ; une fois les documents validés, une annonce suspendue est republiée. Un refus ne change pas le statut de l’annonce. 409 pour une annonce en brouillon, en vérification ou archivée, ou si un renouvellement est déjà en attente.`,
  })
  @ApiOkResponse({
    description: 'Renouvellement en attente d’examen',
    standardSchema: vehicleDocumentsSchema,
  })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  renewDocuments(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: submitVehicleSchema }) body: SubmitVehicle,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.vehicles.renewDocuments(user, id, body, contextOf(request));
  }

  @Post('vehicles/:id/archive')
  @HttpCode(HttpStatus.OK)
  @VehicleIdParam()
  @ApiOperation({
    summary: 'Archiver une annonce',
    description: `${MANAGERS} Définitif : l’annonce disparaît des recherches et sa plaque peut être proposée à nouveau. 409 si elle est déjà archivée.`,
  })
  @ApiOkResponse({ description: 'Annonce archivée', standardSchema: vehicleSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.vehicles.archive(user, id, contextOf(request));
  }
}
