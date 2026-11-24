import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import {
  HealthCheck,
  type HealthCheckResult,
  HealthCheckService,
  type HealthIndicatorResult,
  PrismaHealthIndicator,
} from '@nestjs/terminus';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * GET /api/v1/health
 * 200 si toutes les dépendances répondent, 503 sinon (utilisé par Docker, la CI et la supervision).
 *
 * L'endpoint est public : la réponse ne contient que les statuts « up » / « down ».
 * Les détails d'erreur (hôte, message du driver…) restent dans les logs serveur.
 */
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly prismaHealth: PrismaHealthIndicator,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @HealthCheck()
  async check(): Promise<HealthCheckResult> {
    try {
      return await this.health.check([
        () => this.prismaHealth.pingCheck('database', this.prisma).withTimeout(1500),
      ]);
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        throw new ServiceUnavailableException(sanitize(error.getResponse() as HealthCheckResult));
      }
      throw error;
    }
  }
}

/** Ne conserve que le statut de chaque dépendance. */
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
