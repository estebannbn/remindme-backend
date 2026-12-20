import { Test, TestingModule } from '@nestjs/testing';
import {
  AuthenticationContext,
  AuthenticationModule,
  SignInService,
} from '@nestjs/authentication';
import request from 'supertest';
import { UsersController } from './users.controller.js';
import {
  confirmUserSchema,
  loginUserSchema,
  registerUserSchema,
} from './users.schemas.js';
import { SessionAuth } from './session-auth.provider.js';
import { UsersService, type UserResponse } from './users.service.js';

describe('UsersController', () => {
  let controller: UsersController;
  const mockUsersService = {
    register: vi.fn(),
    confirmRegistration: vi.fn(),
    login: vi.fn(),
  };
  const mockSignInService = {
    signIn: vi.fn(),
    signOut: vi.fn(),
  };
  const mockAuthenticationContext = {
    requireUser: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      imports: [AuthenticationModule.forRoot({ globalGuard: false })],
      controllers: [UsersController],
      providers: [
        { provide: UsersService, useValue: mockUsersService },
        { provide: SignInService, useValue: mockSignInService },
        { provide: AuthenticationContext, useValue: mockAuthenticationContext },
      ],
    }).compile();

    controller = module.get<UsersController>(UsersController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('returns the authenticated user', () => {
    const user: UserResponse = {
      id: 1,
      email: 'alice@example.com',
      userConfirm: false,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    mockAuthenticationContext.requireUser.mockReturnValue(user);

    expect(controller.getMe()).toEqual(user);
    expect(mockAuthenticationContext.requireUser).toHaveBeenCalledOnce();
  });

  it('registers a user via POST body', async () => {
    const createdUser: UserResponse = {
      id: 1,
      email: 'alice@example.com',
      userConfirm: false,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    mockUsersService.register.mockResolvedValue(createdUser);

    await expect(
      controller.register(
        {
          email: 'alice@example.com',
          password: 'password123',
          turnstileToken: 'cf-token',
        },
        '203.0.113.9',
      ),
    ).resolves.toEqual(createdUser);
    expect(mockUsersService.register).toHaveBeenCalledWith(
      {
        email: 'alice@example.com',
        password: 'password123',
        turnstileToken: 'cf-token',
      },
      '203.0.113.9',
    );
  });

  it('signs in a user via POST body', async () => {
    const user: UserResponse = {
      id: 1,
      email: 'alice@example.com',
      userConfirm: false,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    mockUsersService.login.mockResolvedValue(user);

    await expect(
      controller.login({ email: 'alice@example.com', password: 'password123' }),
    ).resolves.toEqual(user);
    expect(mockUsersService.login).toHaveBeenCalledWith({
      email: 'alice@example.com',
      password: 'password123',
    });
    expect(mockSignInService.signIn).toHaveBeenCalledWith('1', {
      method: 'password',
    });
  });

  it('signs out the current session', async () => {
    mockSignInService.signOut.mockResolvedValue(true);

    await expect(controller.logout()).resolves.toBeUndefined();
    expect(mockSignInService.signOut).toHaveBeenCalledOnce();
  });

  it('confirms registration and returns JSON or HTML based on Accept header', async () => {
    const confirmedUser: UserResponse = {
      id: 1,
      email: 'alice@example.com',
      userConfirm: true,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    mockUsersService.confirmRegistration.mockResolvedValue(confirmedUser);

    const jsonMock = vi.fn();
    const sendMock = vi.fn();
    const typeMock = vi.fn(() => ({ send: sendMock }));
    const statusMock = vi.fn(() => ({ json: jsonMock, type: typeMock }));
    const res = { status: statusMock } as never;

    await controller.confirmRegistration(
      { token: 'valid-token' },
      'application/json',
      res,
    );
    expect(mockUsersService.confirmRegistration).toHaveBeenCalledWith('valid-token');
    expect(statusMock).toHaveBeenCalledWith(200);
    expect(jsonMock).toHaveBeenCalledWith(confirmedUser);

    await controller.confirmRegistration(
      { token: 'valid-token' },
      'text/html,application/xhtml+xml',
      res,
    );
    expect(typeMock).toHaveBeenCalledWith('html');
    expect(sendMock).toHaveBeenCalledWith(
      expect.stringContaining('Cuenta confirmada'),
    );
  });
});

describe('users login session cookie', () => {
  it('sets and clears an HttpOnly session cookie on login and logout', async () => {
    const user: UserResponse = {
      id: 1,
      email: 'alice@example.com',
      userConfirm: false,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    const moduleRef = await Test.createTestingModule({
      imports: [AuthenticationModule.forRoot({ globalGuard: false })],
      controllers: [UsersController],
      providers: [
        {
          provide: UsersService,
          useValue: {
            register: vi.fn(),
            login: vi.fn().mockResolvedValue(user),
            findById: vi.fn().mockResolvedValue(user),
          },
        },
        SessionAuth,
      ],
    }).compile();
    const app = moduleRef.createNestApplication();

    try {
      await app.init();

      const loginResponse = await request(app.getHttpServer())
        .post('/users/login')
        .send({ email: user.email, password: 'password123' })
        .expect(200);
      const cookies = loginResponse.get('Set-Cookie') ?? [];

      expect(cookies).toEqual(
        expect.arrayContaining([
          expect.stringContaining('__Host-sid='),
          expect.stringContaining('HttpOnly'),
          expect.stringContaining('Secure'),
        ]),
      );
      expect(loginResponse.body).toMatchObject({
        id: user.id,
        email: user.email,
        createdAt: user.createdAt.toISOString(),
      });

      const cookie = cookies.find((value) => value.startsWith('__Host-sid='));
      if (!cookie) {
        throw new Error('Login did not set a session cookie');
      }
      const [cookiePair] = cookie.split(';');
      if (!cookiePair) {
        throw new Error('Session cookie header was empty');
      }
      await request(app.getHttpServer())
        .get('/users/me')
        .set('Cookie', cookiePair)
        .expect(200)
        .expect({
          ...user,
          createdAt: user.createdAt.toISOString(),
        });
      await request(app.getHttpServer()).get('/users/me').expect(401);

      const logoutResponse = await request(app.getHttpServer())
        .post('/users/logout')
        .set('Cookie', cookiePair)
        .expect(204);
      const clearedCookies = logoutResponse.get('Set-Cookie') ?? [];

      expect(clearedCookies).toEqual(
        expect.arrayContaining([
          expect.stringContaining('__Host-sid=;'),
          expect.stringContaining('Max-Age=0'),
        ]),
      );
    } finally {
      await app.close();
    }
  });
});

describe('users schemas', () => {
  it('registerUserSchema normalizes email and accepts valid credentials with turnstileToken', () => {
    const result = registerUserSchema.safeParse({
      email: '  Alice@Example.COM  ',
      password: 'password123',
      turnstileToken: 'cf-token',
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe('alice@example.com');
    }

    expect(
      registerUserSchema.safeParse({
        email: 'alice@example.com',
        password: 'password123',
      }).success,
    ).toBe(false);
  });

  it('registerUserSchema rejects invalid email and short password', () => {
    const result = registerUserSchema.safeParse({
      email: 'not-an-email',
      password: '123',
    });

    expect(result.success).toBe(false);
  });

  it('loginUserSchema normalizes email and rejects empty password', () => {
    expect(
      loginUserSchema.safeParse({ email: '  Alice@Example.com ', password: 'x' }).success,
    ).toBe(true);
    expect(
      loginUserSchema.safeParse({ email: 'alice@example.com', password: '' }).success,
    ).toBe(false);
  });

  it('confirmUserSchema requires a non-empty token', () => {
    expect(confirmUserSchema.safeParse({ token: '  abc.def  ' }).success).toBe(
      true,
    );
    expect(confirmUserSchema.safeParse({ token: '   ' }).success).toBe(false);
    expect(confirmUserSchema.safeParse({}).success).toBe(false);
  });
});
