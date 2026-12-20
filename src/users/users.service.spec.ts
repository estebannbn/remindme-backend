import { PasswordHasher } from '@nestjs/authentication';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service.js';
import { TurnstileService } from '../turnstile/turnstile.service.js';
import {
  createUserConfirmationToken,
  sendUserConfirmationEmail,
} from '../utils/mailServices.js';
import { UsersService, type UserResponse } from './users.service.js';

vi.mock('../utils/mailServices.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../utils/mailServices.js')>();
  return {
    ...actual,
    sendUserConfirmationEmail: vi.fn(),
  };
});

describe('UsersService', () => {
  let service: UsersService;
  let passwordHasher: PasswordHasher;
  const createMock = vi.fn();
  const firstMock = vi.fn();
  const updateMock = vi.fn();
  const deleteMock = vi.fn();
  const whereMock = vi.fn(() => ({
    first: firstMock,
    update: updateMock,
    delete: deleteMock,
  }));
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
  const mockTurnstileService = {
    verifyToken: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubEnv('USER_CONFIRM_SECRET', 'test-confirmation-secret');
    vi.mocked(sendUserConfirmationEmail).mockResolvedValue({ id: 'email-1' });
    mockTurnstileService.verifyToken.mockResolvedValue(undefined);
    passwordHasher = new PasswordHasher({ logN: 10 });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: PasswordHasher, useValue: passwordHasher },
        { provide: TurnstileService, useValue: mockTurnstileService },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('verifies turnstile, hashes the password, creates a user, and sends confirmation email', async () => {
    const createdUser: UserResponse = {
      id: 1,
      email: 'alice@example.com',
      userConfirm: false,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    createMock.mockResolvedValue(createdUser);

    const result = await service.register(
      {
        email: 'alice@example.com',
        password: 'password123',
        turnstileToken: 'cf-token-123',
      },
      '203.0.113.5',
    );

    expect(result).toEqual(createdUser);
    expect(mockTurnstileService.verifyToken).toHaveBeenCalledWith(
      'cf-token-123',
      { remoteIp: '203.0.113.5', expectedAction: 'register' },
    );
    expect(selectMock).toHaveBeenCalledWith(
      'id',
      'email',
      'userConfirm',
      'createdAt',
    );
    expect(createMock).toHaveBeenCalledTimes(1);
    const createArg = createMock.mock.calls[0][0] as {
      email: string;
      password: string;
    };
    expect(createArg.email).toBe('alice@example.com');
    expect(createArg.password).not.toBe('password123');
    expect(createArg.password.length).toBeGreaterThan(20);
    expect(sendUserConfirmationEmail).toHaveBeenCalledWith({
      to: 'alice@example.com',
      userId: 1,
    });
  });

  it('aborts registration before creating user when turnstile verification fails', async () => {
    mockTurnstileService.verifyToken.mockRejectedValue(
      new BadRequestException('Turnstile verification failed'),
    );

    await expect(
      service.register({
        email: 'alice@example.com',
        password: 'password123',
        turnstileToken: 'bad-token',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(createMock).not.toHaveBeenCalled();
    expect(sendUserConfirmationEmail).not.toHaveBeenCalled();
  });

  it('deletes the created user if sending confirmation email fails', async () => {
    const createdUser: UserResponse = {
      id: 9,
      email: 'alice@example.com',
      userConfirm: false,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    createMock.mockResolvedValue(createdUser);
    deleteMock.mockResolvedValue({ id: 9 });
    vi.mocked(sendUserConfirmationEmail).mockRejectedValue(
      new Error('Email delivery failed'),
    );

    await expect(
      service.register({
        email: 'alice@example.com',
        password: 'password123',
        turnstileToken: 'cf-token-123',
      }),
    ).rejects.toThrow('Email delivery failed');

    expect(whereMock).toHaveBeenCalledWith({ id: 9 });
    expect(deleteMock).toHaveBeenCalledOnce();
  });

  it('throws ConflictException when Postgres reports unique violation 23505', async () => {
    createMock.mockRejectedValue({ kind: 'sql_query', sqlState: '23505' });

    await expect(
      service.register({
        email: 'alice@example.com',
        password: 'password123',
        turnstileToken: 'cf-token-123',
      }),
    ).rejects.toThrow(ConflictException);
    expect(sendUserConfirmationEmail).not.toHaveBeenCalled();
  });

  it('confirms registration and sets userConfirm to true for a valid token', async () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    firstMock.mockResolvedValue({
      id: 1,
      email: 'alice@example.com',
      userConfirm: false,
      createdAt,
    });
    updateMock.mockResolvedValue({ id: 1 });

    const token = createUserConfirmationToken({
      userId: 1,
      email: 'alice@example.com',
    });

    await expect(service.confirmRegistration(token)).resolves.toEqual({
      id: 1,
      email: 'alice@example.com',
      userConfirm: true,
      createdAt,
    });
    expect(whereMock).toHaveBeenCalledWith({ id: 1 });
    expect(updateMock).toHaveBeenCalledWith({ userConfirm: true });
  });

  it('throws BadRequestException when confirmation token is invalid', async () => {
    await expect(service.confirmRegistration('bad.token')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('throws NotFoundException when confirmation user does not exist', async () => {
    firstMock.mockResolvedValue(null);
    const token = createUserConfirmationToken({
      userId: 999,
      email: 'missing@example.com',
    });

    await expect(service.confirmRegistration(token)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('verifies password and returns the user without password on valid confirmed login', async () => {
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

  it('throws ForbiddenException when userConfirm is false', async () => {
    const hashed = await passwordHasher.hash('password123');
    firstMock.mockResolvedValue({
      id: 1,
      email: 'alice@example.com',
      password: hashed,
      userConfirm: false,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    });

    await expect(
      service.login({
        email: 'alice@example.com',
        password: 'password123',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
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
