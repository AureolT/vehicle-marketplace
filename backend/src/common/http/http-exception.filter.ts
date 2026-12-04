import { STATUS_CODES } from 'node:http';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { ErrorResponse } from './error-response.schema.js';
import { reportError } from '../../observability/error-tracking.js';

const statusText = (status: number): string => STATUS_CODES[status] ?? 'Error';

export function toErrorBody(exception: HttpException): unknown {
  const status = exception.getStatus();
  const response = exception.getResponse();

  if (typeof response === 'string') {
    return {
      statusCode: status,
      error: statusText(status),
      message: response,
    } satisfies ErrorResponse;
  }
  // Une réponse sans « message » est un corps métier structuré (ex. health check) : on la conserve.
  if (!('message' in response)) {
    return response;
  }
  const { message, error, code } = response as {
    message: string | string[];
    error?: unknown;
    code?: unknown;
  };
  return {
    statusCode: status,
    error: typeof error === 'string' ? error : statusText(status),
    message,
    ...(typeof code === 'string' ? { code } : {}),
  } satisfies ErrorResponse;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.adapterHost;
    const reply = host.switchToHttp().getResponse<unknown>();

    if (exception instanceof HttpException) {
      httpAdapter.reply(reply, toErrorBody(exception), exception.getStatus());
      return;
    }

    this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    reportError(exception, { source: 'http' });
    const status = HttpStatus.INTERNAL_SERVER_ERROR;
    httpAdapter.reply(
      reply,
      {
        statusCode: status,
        error: statusText(status),
        message: 'Une erreur interne est survenue.',
      } satisfies ErrorResponse,
      status,
    );
  }
}
