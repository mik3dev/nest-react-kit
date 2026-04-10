import 'reflect-metadata';
import helmet from 'helmet';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';

import { AppModule } from './app.module.js';
import { EnvService } from './config/env.service.js';

let app: NestExpressApplication | null = null;

async function bootstrap() {
  app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.enableShutdownHooks();
  app.use(helmet());

  const env = app.get(EnvService);
  const origins = env.get('CORS_ORIGINS');
  app.enableCors({
    origin: origins,
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['content-type', 'x-csrf-token'],
  });

  // Express behind a proxy (dev/prod) — trust the first hop so `req.ip`
  // reflects the real client IP used by the throttler and ip-allowlist.
  app.set('trust proxy', 1);

  const port = env.get('API_PORT');
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`[api] listening on http://localhost:${port}`);
}

async function shutdown() {
  if (app) {
    await app.close();
    app = null;
  }
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

bootstrap().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('[api] failed to bootstrap:', err);
  process.exit(1);
});
