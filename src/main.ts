import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule, ObserveInstrument } from './app.module.js';
import { configureCors } from './cors.config.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    instrument: ObserveInstrument,
  });

  // Trust the first reverse proxy hop (e.g. Railway) so client IPs and HTTPS headers resolve accurately.
  app.set('trust proxy', 1);
  configureCors(app);

  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
