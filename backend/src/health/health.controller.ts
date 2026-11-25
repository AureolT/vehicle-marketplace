import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  HealthCheck,
  type HealthCheckResult,
  HealthCheckService,
  type HealthIndicatorResult,
  PrismaHealthIndicator,
} from '@nestjs/terminus';
import { Public } from '../auth/auth.decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { healthErrorSchema, healthOkSchema } from './health.schemas.js';
import { RedisHealthIndicator } from './redis.health.js';

@Public()
@ApiTags('Santé')
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly prismaHealth: PrismaHealthIndicator,
    private readonly prisma: PrismaService,
    private readonly redisHealth: RedisHealthIndicator,
  ) {}

  @Get()
  @HealthCheck({ swaggerDocumentation: false })
  @ApiOperation({
    summary: "Vérifier l'état de l'API et de ses dépendances",
    description:
      'Route publique utilisée par Docker, la CI et la supervision. Ne renvoie que les statuts, jamais de détail technique.',
  })
  @ApiOkResponse({
    description: 'Toutes les dépendances répondent',
    standardSchema: healthOkSchema,
  })
  @ApiServiceUnavailableResponse({
    description: 'Au moins une dépendance ne répond pas',
    standardSchema: healthErrorSchema,
  })
  async check(): Promise<HealthCheckResult> {
    try {
      return await this.health.check([
        () => this.prismaHealth.pingCheck('database', this.prisma).withTimeout(1500),
        () => this.redisHealth.pingCheck('redis'),
      ]);
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        throw new ServiceUnavailableException(sanitize(error.getResponse() as HealthCheckResult));
      }
      throw error;
    }
  }
}

// La réponse est publique : on retire les messages du driver, qui exposeraient l'hôte de la base.
function sanitize(result: HealthCheckResult): HealthCheckResult {
  const statusOnly = (section?: Partial<HealthIndicatorResult>): HealthIndicatorResult =>
    Object.fromEntries(
      Object.entries(section ?? {}).flatMap(([key, value]) =>
        value ? [[key, { status: value.status }]] : [],
      ),
    );

  return {
    status: result.status,
    info: statusOnly(result.info),
    error: statusOnly(result.error),
    details: statusOnly(result.details),
  };
}
