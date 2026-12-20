import { PasswordHasher } from '@nestjs/authentication';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { TurnstileModule } from '../turnstile/turnstile.module.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';
import { SessionAuth } from './session-auth.provider.js';

@Module({
  imports: [PrismaModule, TurnstileModule],
  controllers: [UsersController],
  providers: [UsersService, PasswordHasher, SessionAuth],
  exports: [UsersService],
})
export class UsersModule {}
