import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { configureApp } from '../configure-app.js';
import { createOpenApiDocument } from './openapi.js';

const output = resolve(process.argv[2] ?? 'openapi.json');

const app = configureApp(await NestFactory.create(AppModule, { logger: ['error', 'warn'] }));
const document = createOpenApiDocument(app);
await writeFile(output, `${JSON.stringify(document, null, 2)}\n`);
await app.close();

console.log(`Spécification OpenAPI écrite dans ${output}`);
