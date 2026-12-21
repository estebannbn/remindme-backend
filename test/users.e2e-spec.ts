import { PasswordHasher } from '@nestjs/authentication';
import { type INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { type App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TurnstileService } from '../src/turnstile/turnstile.service.js';
import {
  createUserConfirmationToken,
  sendUserConfirmationEmail,
} from '../src/utils/mailServices.js';

vi.mock('../src/utils/mailServices.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../src/utils/mailServices.js')>();
  return {
    ...actual,
    sendUserConfirmationEmail: vi.fn(),
  };
});

describe('Users (e2e)', () => {
  let app: INestApplication<App>;
  const passwordHasher = new PasswordHasher({ logN: 10 });
  const createMock = vi.fn();
  const firstMock = vi.fn();
  const updateMock = vi.fn();
  const deleteMock = vi.fn();
  const sessionCreateMock = vi.fn();
  const sessionDeleteAllMock = vi.fn();
  const sessionWhereMock = vi.fn(() => ({
    deleteAll: sessionDeleteAllMock,
    where: vi.fn(() => ({ updateAll: vi.fn() })),
    delete: vi.fn().mockResolvedValue(null),
    first: vi.fn().mockResolvedValue(null),
    all: vi.fn(() => ({ toArray: vi.fn().mockResolvedValue([]) })),
  }));

  const mockPrismaService = {
    orm: {
      public: {
        User: {
          select: () => ({
            create: createMock,
            where: () => ({ first: firstMock }),
          }),
          where: () => ({ update: updateMock, delete: deleteMock }),
        },
        Session: {
          select: () => ({ where: sessionWhereMock }),
          where: sessionWhereMock,
          create: sessionCreateMock,
        },
      },
    },
  };

  const mockTurnstileService = {
    verifyToken: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubEnv('USER_CONFIRM_SECRET', 'test-e2e-confirmation-secret');
    vi.mocked(sendUserConfirmationEmail).mockResolvedValue({ id: 'email-1' });
    mockTurnstileService.verifyToken.mockResolvedValue(undefined);

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrismaService)
      .overrideProvider(PasswordHasher)
      .useValue(passwordHasher)
      .overrideProvider(TurnstileService)
      .useValue(mockTurnstileService)
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await app.close();
  });

  it('POST /users registers a user, sends confirmation email, and returns 201 without password', async () => {
    createMock.mockResolvedValue({
      id: 1,
      email: 'alice@example.com',
      userConfirm: false,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    });

    const res = await request(app.getHttpServer())
      .post('/users')
      .send({
        email: '  Alice@Example.com  ',
        password: 'password123',
        turnstileToken: 'cf-e2e-token',
      })
      .expect(201);

    expect(res.body).toEqual({
      id: 1,
      email: 'alice@example.com',
      userConfirm: false,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    expect(res.body).not.toHaveProperty('password');
    expect(mockTurnstileService.verifyToken).toHaveBeenCalledWith(
      'cf-e2e-token',
      expect.objectContaining({ expectedAction: 'register' }),
    );
    expect(sendUserConfirmationEmail).toHaveBeenCalledWith({
      to: 'alice@example.com',
      userId: 1,
    });
  });

  it('GET /users/confirm confirms the user and sets userConfirm to true', async () => {
    firstMock.mockResolvedValue({
      id: 1,
      email: 'alice@example.com',
      userConfirm: false,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    updateMock.mockResolvedValue({ id: 1 });

    const token = createUserConfirmationToken({
      userId: 1,
      email: 'alice@example.com',
    });

    const res = await request(app.getHttpServer())
      .get(`/users/confirm?token=${encodeURIComponent(token)}`)
      .expect(200);

    expect(res.body).toEqual({
      id: 1,
      email: 'alice@example.com',
      userConfirm: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    expect(updateMock).toHaveBeenCalledWith({ userConfirm: true });
  });

  it('POST /users returns 400 on invalid email, short password, or missing turnstileToken', async () => {
    await request(app.getHttpServer())
      .post('/users')
      .send({ email: 'bad-email', password: '123', turnstileToken: 'cf-token' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/users')
      .send({ email: 'alice@example.com', password: 'password123' })
      .expect(400);

    expect(createMock).not.toHaveBeenCalled();
  });

  it('POST /users returns 409 when email already exists', async () => {
    createMock.mockRejectedValue({ kind: 'sql_query', sqlState: '23505' });

    await request(app.getHttpServer())
      .post('/users')
      .send({
        email: 'alice@example.com',
        password: 'password123',
        turnstileToken: 'cf-e2e-token',
      })
      .expect(409);
  });

  it('POST /users/login returns 403 when userConfirm is false', async () => {
    const hashed = await passwordHasher.hash('password123');
    firstMock.mockResolvedValue({
      id: 1,
      email: 'alice@example.com',
      password: hashed,
      userConfirm: false,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    });

    await request(app.getHttpServer())
      .post('/users/login')
      .send({ email: 'alice@example.com', password: 'password123' })
      .expect(403);
  });

  it('POST /users/login returns 200 without password when confirmed credentials match', async () => {
    const hashed = await passwordHasher.hash('password123');
    firstMock.mockResolvedValue({
      id: 1,
      email: 'alice@example.com',
      password: hashed,
      userConfirm: true,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    });

    const res = await request(app.getHttpServer())
      .post('/users/login')
      .send({ email: '  Alice@Example.com  ', password: 'password123' })
      .expect(200);

    expect(res.body).toEqual({
      id: 1,
      email: 'alice@example.com',
      userConfirm: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    expect(res.body).not.toHaveProperty('password');
  });

  it('POST /users/login returns 401 when password is wrong or user does not exist', async () => {
    const hashed = await passwordHasher.hash('password123');
    firstMock.mockResolvedValue({
      id: 1,
      email: 'alice@example.com',
      password: hashed,
      userConfirm: true,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    });

    await request(app.getHttpServer())
      .post('/users/login')
      .send({ email: 'alice@example.com', password: 'wrong' })
      .expect(401);

    firstMock.mockResolvedValue(null);

    await request(app.getHttpServer())
      .post('/users/login')
      .send({ email: 'missing@example.com', password: 'password123' })
      .expect(401);
  });

  it('POST /users/login returns 400 on invalid payload', async () => {
    await request(app.getHttpServer())
      .post('/users/login')
      .send({ email: 'bad-email', password: '' })
      .expect(400);

    expect(firstMock).not.toHaveBeenCalled();
  });
});
