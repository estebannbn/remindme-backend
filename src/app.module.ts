import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { AuthenticationModule } from '@nestjs/authentication';
import { APP_PIPE } from '@nestjs/core';
import { createObserveModule } from '@nestjs/observe';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { buildSessionOptions } from './cors.config.js';
import { UsersModule } from './users/users.module.js';
import { RemindersModule } from './reminders/reminders.module.js';
import { CollectionsModule } from './collections/collections.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    AuthenticationModule.forRootAsync({
      globalGuard: false,
      useFactory: () => ({
        session: buildSessionOptions(),
      }),
    }),
    ScheduleModule.forRoot(),
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com,
    // then run `npx @nestjs/observe link` to write your key pair into .env.
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
      appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
      serviceId: 'remindme-backend',
    }),
    UsersModule,
    RemindersModule,
    CollectionsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_PIPE,
      useClass: StandardSchemaValidationPipe,
    },
  ],
})
export class AppModule {}
