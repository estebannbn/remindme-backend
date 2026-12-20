import { PasswordHasher } from '@nestjs/authentication';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { isPostgresUniqueViolation } from '../prisma/is-postgres-unique-violation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { TurnstileService } from '../turnstile/turnstile.service.js';
import {
  InvalidConfirmationTokenError,
  sendUserConfirmationEmail,
  verifyUserConfirmationToken,
} from '../utils/mailServices.js';
import type { LoginUserDto, RegisterUserDto } from './users.schemas.js';

export interface UserResponse {
  id: number;
  email: string;
  userConfirm: boolean;
  createdAt: Date;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordHasher: PasswordHasher,
    private readonly turnstileService: TurnstileService,
  ) {}

  async register(dto: RegisterUserDto, remoteIp?: string): Promise<UserResponse> {
    await this.turnstileService.verifyToken(dto.turnstileToken, {
      remoteIp,
      expectedAction: 'register',
    });

    const passwordHash = await this.passwordHasher.hash(dto.password);

    let createdUser: UserResponse;
    try {
      createdUser = await this.prisma.orm.public.User.select(
        'id',
        'email',
        'userConfirm',
        'createdAt',
      ).create({
        email: dto.email,
        password: passwordHash,
      });
    } catch (error) {
      if (isPostgresUniqueViolation(error)) {
        throw new ConflictException(`Email "${dto.email}" is already registered`);
      }
      throw error;
    }

    try {
      await sendUserConfirmationEmail({
        to: createdUser.email,
        userId: createdUser.id,
      });
    } catch (error) {
      await this.prisma.orm.public.User.where({ id: createdUser.id })
        .delete()
        .catch(() => undefined);
      throw error;
    }

    return createdUser;
  }

  async confirmRegistration(token: string): Promise<UserResponse> {
    let payload: { userId: number; email: string };
    try {
      payload = verifyUserConfirmationToken(token);
    } catch (error) {
      if (error instanceof InvalidConfirmationTokenError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }

    const user = await this.prisma.orm.public.User.select(
      'id',
      'email',
      'userConfirm',
      'createdAt',
    )
      .where({ id: payload.userId })
      .first();

    if (!user || user.email !== payload.email) {
      throw new NotFoundException('User not found');
    }

    if (!user.userConfirm) {
      await this.prisma.orm.public.User.where({ id: user.id }).update({
        userConfirm: true,
      });
    }

    return {
      ...user,
      userConfirm: true,
    };
  }

  async login(dto: LoginUserDto): Promise<UserResponse> {
    const found = await this.prisma.orm.public.User.select(
      'id',
      'email',
      'password',
      'userConfirm',
      'createdAt',
    )
      .where((u) => u.email.eq(dto.email))
      .first();

    // Always run verify() even when no user is found so unknown emails take as long as wrong passwords.
    const valid = await this.passwordHasher.verify(dto.password, found?.password);
    if (!valid || !found) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!found.userConfirm) {
      throw new ForbiddenException(
        'You must confirm your email before signing in',
      );
    }

    if (this.passwordHasher.needsRehash(found.password)) {
      await this.prisma.orm.public.User.where({ id: found.id }).update({
        password: await this.passwordHasher.hash(dto.password),
      });
    }

    const { password: _password, ...user } = found;
    return user;
  }

  findById(id: number): Promise<UserResponse | null> {
    return this.prisma.orm.public.User.select(
      'id',
      'email',
      'userConfirm',
      'createdAt',
    )
      .where({ id })
      .first();
  }
}
