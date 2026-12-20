import {
  AuthenticationModule,
  SessionService,
} from '@nestjs/authentication';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { SessionAuth } from '../users/session-auth.provider.js';
import { UsersService, type UserResponse } from '../users/users.service.js';
import { CollectionsService, type CollectionResponse } from './collections.service.js';
import { CollectionsController } from './collections.controller.js';
import {
  CollectionSchema,
  listCollectionsQuerySchema,
  type CreateCollectionDto,
} from './collections.schemas.js';

describe('CollectionsController', () => {
  let controller: CollectionsController;
  let moduleRef: TestingModule;
  const findBySessionUserMock = vi.fn<CollectionsService['findBySessionUser']>();
  const findOneBySessionUserMock = vi.fn<CollectionsService['findOneBySessionUser']>();
  const createMock = vi.fn<CollectionsService['create']>();
  const deleteCollectionMock = vi.fn<CollectionsService['deleteCollection']>();
  const mockUsersService = {
    findById: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    moduleRef = await Test.createTestingModule({
      imports: [AuthenticationModule.forRoot({ globalGuard: false })],
      controllers: [CollectionsController],
      providers: [
        {
          provide: CollectionsService,
          useValue: {
            findBySessionUser: findBySessionUserMock,
            findOneBySessionUser: findOneBySessionUserMock,
            create: createMock,
            deleteCollection: deleteCollectionMock,
          },
        },
        { provide: UsersService, useValue: mockUsersService },
        SessionAuth,
      ],
    }).compile();

    controller = moduleRef.get<CollectionsController>(CollectionsController);
  });

  it('lists collections for the authenticated session user', async () => {
    const user: UserResponse = {
      id: 1,
      email: 'alice@example.com',
      userConfirm: true,
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
    };
    const response: CollectionResponse[] = [
      {
        id: 2,
        title: 'Estudio',
        description: '',
        scheduledAt: new Date('2027-02-19T22:00:00.000Z'),
        userId: 1,
        createdAt: new Date('2026-12-05T00:00:00.000Z'),
        updatedAt: new Date('2026-12-05T00:00:00.000Z'),
      },
    ];
    mockUsersService.findById.mockResolvedValue(user);
    findBySessionUserMock.mockResolvedValue(response);

    const issuedSession = await moduleRef
      .get(SessionService)
      .create(String(user.id));
    const [cookiePair] = issuedSession.cookie.split(';');
    if (!cookiePair) {
      throw new Error('Session cookie was empty');
    }

    const app = moduleRef.createNestApplication();
    try {
      await app.init();

      await request(app.getHttpServer())
        .get('/collections?sort=oldest')
        .set('Cookie', cookiePair)
        .expect(200)
        .expect([
          {
            ...response[0],
            scheduledAt: response[0].scheduledAt.toISOString(),
            createdAt: response[0].createdAt.toISOString(),
            updatedAt: response[0].updatedAt.toISOString(),
          },
        ]);
      expect(findBySessionUserMock).toHaveBeenCalledWith('oldest');

      await request(app.getHttpServer()).get('/collections').expect(401);
    } finally {
      await app.close();
    }
  });

  it('delegates collection creation to the service', async () => {
    const body: CreateCollectionDto = {
      title: 'Work',
      description: 'Work reminders',
      scheduledAt: '2026-12-10T09:00:00.000Z',
    };
    const response: CollectionResponse = {
      id: 2,
      ...body,
      description: body.description ?? '',
      scheduledAt: new Date(body.scheduledAt),
      createdAt: new Date('2026-12-03T00:00:00.000Z'),
      updatedAt: new Date('2026-12-03T00:00:00.000Z'),
    };
    createMock.mockResolvedValue(response);

    await expect(controller.create(body)).resolves.toEqual(response);
    expect(createMock).toHaveBeenCalledWith(body);
  });

  it('creates a collection only for the authenticated session user', async () => {
    const user: UserResponse = {
      id: 1,
      email: 'alice@example.com',
      userConfirm: true,
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
    };
    const body = {
      title: 'Work',
      description: 'Work reminders',
      scheduledAt: '2026-12-10T09:00:00.000Z',
    };
    const response: CollectionResponse = {
      id: 2,
      ...body,
      userId: user.id,
      scheduledAt: new Date(body.scheduledAt),
      createdAt: new Date('2026-12-03T00:00:00.000Z'),
      updatedAt: new Date('2026-12-03T00:00:00.000Z'),
    };
    mockUsersService.findById.mockResolvedValue(user);
    createMock.mockResolvedValue(response);

    const issuedSession = await moduleRef
      .get(SessionService)
      .create(String(user.id));
    const [cookiePair] = issuedSession.cookie.split(';');
    if (!cookiePair) {
      throw new Error('Session cookie was empty');
    }

    const app = moduleRef.createNestApplication();
    try {
      await app.init();

      await request(app.getHttpServer())
        .post('/collections')
        .set('Cookie', cookiePair)
        .send(body)
        .expect(201)
        .expect({
          ...response,
          scheduledAt: response.scheduledAt.toISOString(),
          createdAt: response.createdAt.toISOString(),
          updatedAt: response.updatedAt.toISOString(),
        });
      expect(createMock).toHaveBeenCalledWith(body);

      await request(app.getHttpServer())
        .post('/collections')
        .send(body)
        .expect(401);
      expect(createMock).toHaveBeenCalledOnce();
    } finally {
      await app.close();
    }
  });

  it('delegates collection deletion to the service', async () => {
    deleteCollectionMock.mockResolvedValue(undefined);

    await expect(controller.deleteCollection(7)).resolves.toBeUndefined();
    expect(deleteCollectionMock).toHaveBeenCalledWith(7);
  });

  it('exposes DELETE /collections/:id with a 204 response and validates the id', async () => {
    deleteCollectionMock.mockResolvedValue(undefined);

    const app = moduleRef.createNestApplication();
    try {
      await app.init();

      await request(app.getHttpServer()).delete('/collections/7').expect(204);
      expect(deleteCollectionMock).toHaveBeenCalledWith(7);

      await request(app.getHttpServer())
        .delete('/collections/not-an-id')
        .expect(400);
      expect(deleteCollectionMock).toHaveBeenCalledTimes(1);
    } finally {
      await app.close();
    }
  });
});

describe('listCollectionsQuerySchema', () => {
  it('defaults sort to newest and accepts newest or oldest', () => {
    expect(listCollectionsQuerySchema.parse({})).toEqual({ sort: 'newest' });
    expect(listCollectionsQuerySchema.parse({ sort: 'oldest' })).toEqual({
      sort: 'oldest',
    });
    expect(listCollectionsQuerySchema.safeParse({ sort: 'title' }).success).toBe(
      false,
    );
  });

  describe('CollectionSchema', () => {
    it('rejects dates before the current minute and accepts the current minute', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-12T16:00:30.000Z'));

      try {
        const base = {
          title: 'Work',
          scheduledAt: '2026-12-12T16:00:00.000Z',
        };

        expect(
          CollectionSchema.safeParse({
            ...base,
            scheduledAt: '2026-12-12T15:59:00.000Z',
          }).success,
        ).toBe(false);
        expect(CollectionSchema.safeParse(base).success).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
