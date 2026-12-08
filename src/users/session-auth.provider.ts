import {
  AuthenticationRegistry,
  SessionCookieProvider,
  type SessionRecord,
} from '@nestjs/authentication';
import { Injectable } from '@nestjs/common';
import { UsersService, type UserResponse } from './users.service.js';

@Injectable()
export class SessionAuth extends SessionCookieProvider<UserResponse> {
  constructor(
    private readonly usersService: UsersService,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this);
  }

  protected validate(session: SessionRecord): Promise<UserResponse | null> {
    const userId = Number(session.userId);
    if (!Number.isSafeInteger(userId) || userId <= 0) {
      return Promise.resolve(null);
    }

    return this.usersService.findById(userId);
  }
}

