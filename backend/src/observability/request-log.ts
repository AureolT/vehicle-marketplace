import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const logger = new Logger('HTTP');

// Les sondes de santé interrogent l'API chaque minute : elles noieraient le journal.
const QUIET_PATHS = new Set(['/api/v1/health']);

export interface RequestLogEntry {
  method: string;
  path: string;
  status: number;
  durationMs: number;
}

// Une ligne par requête : méthode, chemin sans la chaîne de requête (recherches, e-mails saisis),
// statut et durée. Ni adresse IP, ni navigateur, ni corps : le journal reste sans donnée personnelle.
export function requestLogEntry(
  request: Request,
  status: number,
  startedAt: bigint,
): RequestLogEntry {
  return {
    method: request.method,
    path: (request.originalUrl ?? request.url).split('?')[0] ?? '',
    status,
    durationMs: Math.round(Number(process.hrtime.bigint() - startedAt) / 1e5) / 10,
  };
}

export function requestLog(request: Request, response: Response, next: NextFunction): void {
  const startedAt = process.hrtime.bigint();
  response.on('finish', () => {
    const entry = requestLogEntry(request, response.statusCode, startedAt);
    if (QUIET_PATHS.has(entry.path) && entry.status < 400) return;
    if (entry.status >= 500) logger.error(entry);
    else if (entry.status >= 400) logger.warn(entry);
    else logger.log(entry);
  });
  next();
}
