import {
  AuthenticationModule,
  SessionService,
} from '@nestjs/authentication';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { UsersService, type UserResponse } from '../users/users.service.js';
import { SessionAuth } from '../users/session-auth.provider.js';
import { RemindersController } from './reminders.controller.js';
import {
  pageTitleQuerySchema,
  quickReminderSchema,
  standardReminderSchema,
} from './reminders.schemas.js';
import {
  RemindersService,
  type QuickReminderResponse,
  type StandardReminderResponse,
} from './reminders.service.js';

describe('RemindersController', () => {
  let controller: RemindersController;
  let moduleRef: TestingModule;
  const mockRemindersService = {
    getPageTitle: vi.fn(),
    getRemindersByCollectionId: vi.fn(),
    getRemindersByEmail: vi.fn(),
    createQuickReminder: vi.fn(),
    createStandardReminder: vi.fn(),
    deleteReminder: vi.fn(),
  };
  const mockUsersService = {
    findById: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    moduleRef = await Test.createTestingModule({
      imports: [AuthenticationModule.forRoot({ globalGuard: false })],
      controllers: [RemindersController],
      providers: [
        { provide: RemindersService, useValue: mockRemindersService },
        { provide: UsersService, useValue: mockUsersService },
        SessionAuth,
      ],
    }).compile();

    controller = moduleRef.get<RemindersController>(RemindersController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('gets page title for a valid url query', async () => {
    mockRemindersService.getPageTitle.mockResolvedValue({
      title: 'Example Domain',
    });

    await expect(
      controller.getPageTitle({ url: 'https://example.com' }),
    ).resolves.toEqual({ title: 'Example Domain' });
    expect(mockRemindersService.getPageTitle).toHaveBeenCalledWith(
      'https://example.com',
    );
  });

  it('gets reminders for a collection', async () => {
    const response: StandardReminderResponse[] = [
      {
        id: 2,
        title: 'Submit report',
        content: 'Send the weekly report',
        collectionId: 5,
        createdAt: new Date('2026-12-02T00:00:00.000Z'),
      },
    ];
    mockRemindersService.getRemindersByCollectionId.mockResolvedValue(response);

    await expect(controller.getRemindersByCollectionId(5)).resolves.toEqual(
      response,
    );
    expect(mockRemindersService.getRemindersByCollectionId).toHaveBeenCalledWith(
      5,
    );
  });

  it('gets quick reminders for the authenticated session user', async () => {
    const user: UserResponse = {
      id: 1,
      email: 'alice@example.com',
      userConfirm: true,
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
    };
    const response: QuickReminderResponse[] = [
      {
        id: 3,
        title: 'Call the dentist',
        content: 'Book an appointment',
        scheduledAt: new Date('2026-12-03T10:00:00.000Z'),
        quickReminderEmail: user.email,
        quickReminderConfirm: false,
        createdAt: new Date('2026-12-02T00:00:00.000Z'),
      },
    ];
    mockUsersService.findById.mockResolvedValue(user);
    mockRemindersService.getRemindersByEmail.mockResolvedValue(response);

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
        .get('/reminders/quick')
        .set('Cookie', cookiePair)
        .expect(200)
        .expect([
          {
            ...response[0],
            scheduledAt: response[0].scheduledAt?.toISOString(),
            createdAt: response[0].createdAt.toISOString(),
          },
        ]);
      expect(mockRemindersService.getRemindersByEmail).toHaveBeenCalledOnce();

      await request(app.getHttpServer())
        .get('/reminders/quick')
        .expect(401);
      expect(mockRemindersService.getRemindersByEmail).toHaveBeenCalledOnce();
    } finally {
      await app.close();
    }
  });

  it('creates a quick reminder with the request body', async () => {
    const response: QuickReminderResponse = {
      id: 1,
      title: 'Call the dentist',
      content: 'Book an appointment',
      scheduledAt: new Date('2026-12-03T10:00:00.000Z'),
      quickReminderEmail: 'alice@example.com',
      quickReminderConfirm: false,
      createdAt: new Date('2026-12-02T00:00:00.000Z'),
    };
    const body = {
      title: 'Call the dentist',
      content: 'Book an appointment',
      scheduledAt: '2026-12-03T10:00:00.000Z',
      quickReminderEmail: 'alice@example.com',
    };
    mockRemindersService.createQuickReminder.mockResolvedValue(response);

    await expect(
      controller.createQuickReminder(body, '203.0.113.5'),
    ).resolves.toEqual(response);
    expect(mockRemindersService.createQuickReminder).toHaveBeenCalledWith(
      body,
      '203.0.113.5',
    );
  });

  it('creates a standard reminder with the request body', async () => {
    const response: StandardReminderResponse = {
      id: 2,
      title: 'Submit report',
      content: 'Send the weekly report',
      collectionId: 5,
      createdAt: new Date('2026-12-02T00:00:00.000Z'),
    };
    const body = {
      title: 'Submit report',
      content: 'Send the weekly report',
    };
    mockRemindersService.createStandardReminder.mockResolvedValue(response);

    await expect(controller.createStandardReminder(5, body)).resolves.toEqual(response);
    expect(mockRemindersService.createStandardReminder).toHaveBeenCalledWith(5, body);
  });

  it('deletes a reminder by id', async () => {
    mockRemindersService.deleteReminder.mockResolvedValue(undefined);

    await expect(controller.deleteReminder(7)).resolves.toBeUndefined();
    expect(mockRemindersService.deleteReminder).toHaveBeenCalledWith(7);
  });

  it('exposes DELETE /reminders/:id with a 204 response and validates the id', async () => {
    mockRemindersService.deleteReminder.mockResolvedValue(undefined);

    const app = moduleRef.createNestApplication();
    try {
      await app.init();

      await request(app.getHttpServer())
        .delete('/reminders/7')
        .expect(204);
      expect(mockRemindersService.deleteReminder).toHaveBeenCalledWith(7);

      await request(app.getHttpServer())
        .delete('/reminders/not-an-id')
        .expect(400);
      expect(mockRemindersService.deleteReminder).toHaveBeenCalledTimes(1);
    } finally {
      await app.close();
    }
  });

  it('exposes GET /reminders/:collectionId and validates the collection id', async () => {
    const response: StandardReminderResponse[] = [
      {
        id: 2,
        title: 'Submit report',
        content: 'Send the weekly report',
        collectionId: 5,
        createdAt: new Date('2026-12-02T00:00:00.000Z'),
      },
    ];
    mockRemindersService.getRemindersByCollectionId.mockResolvedValue(response);

    const app = moduleRef.createNestApplication();
    try {
      await app.init();

      await request(app.getHttpServer())
        .get('/reminders/5')
        .expect(200)
        .expect([
          {
            ...response[0],
            createdAt: response[0].createdAt.toISOString(),
          },
        ]);
      expect(mockRemindersService.getRemindersByCollectionId).toHaveBeenCalledWith(5);

      await request(app.getHttpServer())
        .get('/reminders/not-an-id')
        .expect(400);
      expect(mockRemindersService.getRemindersByCollectionId).toHaveBeenCalledTimes(1);
    } finally {
      await app.close();
    }
  });

  it('creates a standard reminder in the authenticated user’s collection from the route id', async () => {
    const user: UserResponse = {
      id: 1,
      email: 'alice@example.com',
      userConfirm: true,
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
    };
    const response: StandardReminderResponse = {
      id: 2,
      title: 'Submit report',
      content: 'Send the weekly report',
      collectionId: 5,
      createdAt: new Date('2026-12-02T00:00:00.000Z'),
    };
    const body = {
      title: 'Submit report',
      content: 'Send the weekly report',
    };
    mockUsersService.findById.mockResolvedValue(user);
    mockRemindersService.createStandardReminder.mockResolvedValue(response);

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
        .post('/reminders/5')
        .set('Cookie', cookiePair)
        .send(body)
        .expect(201)
        .expect({
          ...response,
          createdAt: response.createdAt.toISOString(),
        });
      expect(mockRemindersService.createStandardReminder).toHaveBeenCalledWith(
        5,
        body,
      );

      await request(app.getHttpServer())
        .post('/reminders/not-an-id')
        .set('Cookie', cookiePair)
        .send(body)
        .expect(400);
      expect(mockRemindersService.createStandardReminder).toHaveBeenCalledOnce();

      await request(app.getHttpServer())
        .post('/reminders/5')
        .send(body)
        .expect(401);
      expect(mockRemindersService.createStandardReminder).toHaveBeenCalledOnce();
    } finally {
      await app.close();
    }
  });
});

describe('quickReminderSchema', () => {
  const validReminder = {
    title: 'Call the dentist',
    content: 'Book an appointment',
    scheduledAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    quickReminderEmail: ' Alice@Example.COM ',
  };

  it('requires all quick reminder fields and normalizes the email', () => {
    const result = quickReminderSchema.safeParse(validReminder);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.quickReminderEmail).toBe('alice@example.com');
    }

    expect(
      quickReminderSchema.safeParse({
        title: validReminder.title,
        content: validReminder.content,
        quickReminderEmail: validReminder.quickReminderEmail,
      }).success,
    ).toBe(false);

    expect(
      quickReminderSchema.safeParse({
        title: validReminder.title,
        content: validReminder.content,
        scheduledAt: validReminder.scheduledAt,
      }).success,
    ).toBe(false);
  });

  it('rejects null scheduledAt and quickReminderEmail', () => {
    expect(
      quickReminderSchema.safeParse({
        ...validReminder,
        scheduledAt: null,
      }).success,
    ).toBe(false);

    expect(
      quickReminderSchema.safeParse({
        ...validReminder,
        quickReminderEmail: null,
      }).success,
    ).toBe(false);
  });

  it('rejects empty text, invalid email, and invalid scheduledAt', () => {
    expect(
      quickReminderSchema.safeParse({
        ...validReminder,
        title: '  ',
      }).success,
    ).toBe(false);
    expect(
      quickReminderSchema.safeParse({
        ...validReminder,
        quickReminderEmail: 'not-an-email',
      }).success,
    ).toBe(false);
    expect(
      quickReminderSchema.safeParse({
        ...validReminder,
        scheduledAt: 'next Tuesday',
      }).success,
    ).toBe(false);
    expect(
      quickReminderSchema.safeParse({
        ...validReminder,
        scheduledAt: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
      }).success,
    ).toBe(false);
  });
});

describe('standardReminderSchema', () => {
  const validReminder = {
    title: 'Submit report',
    content: 'Send the weekly report',
  };

  it('requires non-empty reminder text', () => {
    expect(
      standardReminderSchema.safeParse(validReminder).success,
    ).toBe(true);

    expect(
      standardReminderSchema.safeParse({
        ...validReminder,
        title: '  ',
      }).success,
    ).toBe(false);
  });
});

describe('pageTitleQuerySchema', () => {
  it('accepts http and https urls and trims whitespace', () => {
    const result = pageTitleQuerySchema.safeParse({
      url: '  https://example.com/article?id=1  ',
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.url).toBe('https://example.com/article?id=1');
    }
  });

  it('rejects missing, invalid, or non-http urls', () => {
    expect(pageTitleQuerySchema.safeParse({}).success).toBe(false);
    expect(
      pageTitleQuerySchema.safeParse({ url: 'not a url' }).success,
    ).toBe(false);
    expect(
      pageTitleQuerySchema.safeParse({ url: 'ftp://example.com/file' }).success,
    ).toBe(false);
  });
});
