import { PasswordHasher } from '@nestjs/authentication';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service.js';
import { UsersService, type UserResponse } from './users.service.js';

describe('UsersService', () => {
  let service: UsersService;
  let passwordHasher: PasswordHasher;
  const createMock = vi.fn();
  const firstMock = vi.fn();
  const updateMock = vi.fn();
  const whereMock = vi.fn(() => ({ first: firstMock, update: updateMock }));
  const selectMock = vi.fn(() => ({
    create: createMock,
    where: whereMock,
  }));

  const mockPrismaService = {
    orm: {
      public: {
        User: {
          select: selectMock,
          where: whereMock,
        },
      },
    },
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    passwordHasher = new PasswordHasher({ logN: 10 });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: PasswordHasher, useValue: passwordHasher },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('hashes the password and creates a user without returning password', async () => {
    const createdUser: UserResponse = {
      id: 1,
      email: 'alice@example.com',
      userConfirm: false,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    createMock.mockResolvedValue(createdUser);

    const result = await service.register({
      email: 'alice@example.com',
      password: 'password123',
    });

    expect(result).toEqual(createdUser);
    expect(selectMock).toHaveBeenCalledWith('id', 'email', 'userConfirm', 'createdAt');
    expect(createMock).toHaveBeenCalledTimes(1);
    const createArg = createMock.mock.calls[0][0] as { email: string; password: string };
    expect(createArg.email).toBe('alice@example.com');
    expect(createArg.password).not.toBe('password123');
    expect(createArg.password.length).toBeGreaterThan(20);
  });

  it('throws ConflictException when Postgres reports unique violation 23505', async () => {
    createMock.mockRejectedValue({ kind: 'sql_query', sqlState: '23505' });

    await expect(
      service.register({
        email: 'alice@example.com',
        password: 'password123',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('verifies password and returns the user without password on valid login', async () => {
    const hashed = await passwordHasher.hash('password123');
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    firstMock.mockResolvedValue({
      id: 1,
      email: 'alice@example.com',
      password: hashed,
      userConfirm: true,
      createdAt,
    });

    const result = await service.login({
      email: 'alice@example.com',
      password: 'password123',
    });

    expect(result).toEqual({
      id: 1,
      email: 'alice@example.com',
      userConfirm: true,
      createdAt,
    });
    expect(result).not.toHaveProperty('password');
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('throws UnauthorizedException on wrong password', async () => {
    const hashed = await passwordHasher.hash('password123');
    firstMock.mockResolvedValue({
      id: 1,
      email: 'alice@example.com',
      password: hashed,
      userConfirm: true,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    });

    await expect(
      service.login({
        email: 'alice@example.com',
        password: 'wrong-password',
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('still calls verify() and throws UnauthorizedException when user does not exist', async () => {
    const verifySpy = vi.spyOn(passwordHasher, 'verify');
    firstMock.mockResolvedValue(null);

    await expect(
      service.login({
        email: 'missing@example.com',
        password: 'password123',
      }),
    ).rejects.toThrow(UnauthorizedException);

    expect(verifySpy).toHaveBeenCalledWith('password123', undefined);
  });

  it('finds a user by id without selecting the password', async () => {
    const user: UserResponse = {
      id: 1,
      email: 'alice@example.com',
      userConfirm: true,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    firstMock.mockResolvedValue(user);

    await expect(service.findById(1)).resolves.toEqual(user);

    expect(selectMock).toHaveBeenCalledWith(
      'id',
      'email',
      'userConfirm',
      'createdAt',
    );
    expect(whereMock).toHaveBeenCalledWith({ id: 1 });
  });
});
