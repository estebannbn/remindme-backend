import { PasswordHasher } from '@nestjs/authentication';
import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { LoginUserDto, RegisterUserDto } from './users.schemas.js';

export interface UserResponse {
  id: number;
  email: string;
  userConfirm: boolean;
  createdAt: Date;
}

function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && typeof current === 'object' && current !== null; depth++) {
    const candidate = current as { sqlState?: unknown; code?: unknown; cause?: unknown };
    if (candidate.sqlState === '23505' || candidate.code === '23505') {
      return true;
    }
    current = candidate.cause;
  }
  return false;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  async register(dto: RegisterUserDto): Promise<UserResponse> {
    const passwordHash = await this.passwordHasher.hash(dto.password);

    try {
      return await this.prisma.orm.public.User
        .select('id', 'email', 'userConfirm', 'createdAt')
        .create({
          email: dto.email,
          password: passwordHash,
        });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(`Email "${dto.email}" is already registered`);
      }
      throw error;
    }
  }

  async login(dto: LoginUserDto): Promise<UserResponse> {
    const found = await this.prisma.orm.public.User
      .select('id', 'email', 'password', 'userConfirm', 'createdAt')
      .where((u) => u.email.eq(dto.email))
      .first();

    // Always run verify() even when no user is found so unknown emails take as long as wrong passwords.
    const valid = await this.passwordHasher.verify(dto.password, found?.password);
    if (!valid || !found) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (this.passwordHasher.needsRehash(found.password)) {
      await this.prisma.orm.public.User
        .where({ id: found.id })
        .update({ password: await this.passwordHasher.hash(dto.password) });
    }

    const { password: _password, ...user } = found;
    return user;
  }
}
