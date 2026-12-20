import { AuthenticationContext } from '@nestjs/authentication';
import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  TURNSTILE_VERIFICATION_FAILED_CODE,
  TurnstileService,
} from '../turnstile/turnstile.service.js';
import type { UserResponse } from '../users/users.service.js';
import { RemindersService } from './reminders.service.js';

describe('RemindersService', () => {
  let service: RemindersService;
  const mockCreate = vi.fn();
  const mockQueryToArray = vi.fn();
  const mockQueryAll = vi.fn(() => ({ toArray: mockQueryToArray }));
  const mockQueryFirst = vi.fn();
  const mockQueryWhere = vi.fn(() => ({ all: mockQueryAll, first: mockQueryFirst }));
  const authenticatedUser: UserResponse = {
    id: 1,
    email: 'alice@example.com',
    userConfirm: true,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
  };
  const mockAuthenticationContext: {
    user: UserResponse | null;
    requireUser: ReturnType<typeof vi.fn>;
  } = {
    user: authenticatedUser,
    requireUser: vi.fn((): UserResponse => authenticatedUser),
  };
  const mockTurnstileService = {
    verifyToken: vi.fn(),
    createVerificationFailedException: vi.fn(
      (message = 'Turnstile verification failed') =>
        new BadRequestException({
          statusCode: 400,
          code: TURNSTILE_VERIFICATION_FAILED_CODE,
          message,
        }),
    ),
  };
  const mockSelect = vi.fn(() => ({
    create: mockCreate,
    where: mockQueryWhere,
  }));
  const mockDelete = vi.fn();
  const mockWhere = vi.fn(() => ({ delete: mockDelete }));
  const mockPrismaService = {
    orm: {
      public: {
        Reminder: {
          select: mockSelect,
          where: mockWhere,
        },
        Collection: {
          select: mockSelect,
        },
      },
    },
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    mockAuthenticationContext.user = authenticatedUser;
    mockTurnstileService.verifyToken.mockResolvedValue(undefined);
    mockQueryFirst.mockResolvedValue({ id: 5 });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RemindersService,
        { provide: PrismaService, useValue: mockPrismaService },
        {
          provide: AuthenticationContext,
          useValue: mockAuthenticationContext,
        },
        {
          provide: TurnstileService,
          useValue: mockTurnstileService,
        },
      ],
    }).compile();

    service = module.get<RemindersService>(RemindersService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('returns reminders filtered by collection id', async () => {
    const response = [
      {
        id: 2,
        title: 'Submit report',
        content: 'Send the weekly report',
        collectionId: 5,
        createdAt: new Date('2026-12-02T00:00:00.000Z'),
      },
    ];
    mockQueryToArray.mockResolvedValue(response);

    await expect(service.getRemindersByCollectionId(5)).resolves.toEqual(
      response,
    );

    expect(mockSelect).toHaveBeenCalledWith(
      'id',
      'title',
      'content',
      'collectionId',
      'createdAt',
    );
    expect(mockQueryWhere).toHaveBeenCalledWith({ collectionId: 5 });
    expect(mockQueryAll).toHaveBeenCalledOnce();
    expect(mockQueryToArray).toHaveBeenCalledOnce();
  });

  it('returns quick reminders for the authenticated user email', async () => {
    const response = [
      {
        id: 3,
        title: 'Call the dentist',
        content: 'Book an appointment',
        scheduledAt: new Date('2026-12-03T10:00:00.000Z'),
        quickReminderEmail: 'alice@example.com',
        quickReminderConfirm: false,
        createdAt: new Date('2026-12-02T00:00:00.000Z'),
      },
    ];
    mockQueryToArray.mockResolvedValue(response);

    await expect(service.getRemindersByEmail()).resolves.toEqual(response);

    expect(mockAuthenticationContext.requireUser).toHaveBeenCalledOnce();
    expect(mockSelect).toHaveBeenCalledWith(
      'id',
      'title',
      'content',
      'scheduledAt',
      'quickReminderEmail',
      'quickReminderConfirm',
      'createdAt',
    );
    expect(mockQueryWhere).toHaveBeenCalledWith({
      quickReminderEmail: 'alice@example.com',
    });
    expect(mockQueryAll).toHaveBeenCalledOnce();
    expect(mockQueryToArray).toHaveBeenCalledOnce();
  });

  it('persists quick reminder without turnstile when a session user is authenticated', async () => {
    const response = {
      id: 1,
      title: 'Call the dentist',
      content: 'Book an appointment',
      scheduledAt: new Date('2026-12-03T10:00:00.000Z'),
      quickReminderEmail: 'alice@example.com',
      quickReminderConfirm: false,
      createdAt: new Date('2026-12-02T00:00:00.000Z'),
    };
    mockCreate.mockResolvedValue(response);

    await expect(
      service.createQuickReminder({
        title: 'Call the dentist',
        content: 'Book an appointment',
        scheduledAt: '2026-12-03T10:00:00.000Z',
        quickReminderEmail: 'alice@example.com',
      }),
    ).resolves.toEqual(response);

    expect(mockTurnstileService.verifyToken).not.toHaveBeenCalled();
    expect(mockSelect).toHaveBeenCalledWith(
      'id',
      'title',
      'content',
      'scheduledAt',
      'quickReminderEmail',
      'quickReminderConfirm',
      'createdAt',
    );
    expect(mockCreate).toHaveBeenCalledWith({
      title: 'Call the dentist',
      content: 'Book an appointment',
      scheduledAt: new Date('2026-12-03T10:00:00.000Z'),
      quickReminderEmail: 'alice@example.com',
    });
  });

  it('requires and verifies turnstile token when creating a quick reminder anonymously', async () => {
    mockAuthenticationContext.user = null;
    const response = {
      id: 4,
      title: 'Anonymous reminder',
      content: 'https://example.com',
      scheduledAt: new Date('2026-12-03T10:00:00.000Z'),
      quickReminderEmail: 'guest@example.com',
      quickReminderConfirm: false,
      createdAt: new Date('2026-12-02T00:00:00.000Z'),
    };
    mockCreate.mockResolvedValue(response);

    await expect(
      service.createQuickReminder({
        title: 'Anonymous reminder',
        content: 'https://example.com',
        scheduledAt: '2026-12-03T10:00:00.000Z',
        quickReminderEmail: 'guest@example.com',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(mockCreate).not.toHaveBeenCalled();

    await expect(
      service.createQuickReminder(
        {
          title: 'Anonymous reminder',
          content: 'https://example.com',
          scheduledAt: '2026-12-03T10:00:00.000Z',
          quickReminderEmail: 'guest@example.com',
          turnstileToken: 'cf-anon-token',
        },
        '203.0.113.11',
      ),
    ).resolves.toEqual(response);

    expect(mockTurnstileService.verifyToken).toHaveBeenCalledWith(
      'cf-anon-token',
      { remoteIp: '203.0.113.11', expectedAction: 'quick_reminder' },
    );
    expect(mockCreate).toHaveBeenCalledWith({
      title: 'Anonymous reminder',
      content: 'https://example.com',
      scheduledAt: new Date('2026-12-03T10:00:00.000Z'),
      quickReminderEmail: 'guest@example.com',
    });
  });

  it('creates a standard reminder in the specified collection', async () => {
    const response = {
      id: 2,
      title: 'Submit report',
      content: 'Send the weekly report',
      collectionId: 5,
      createdAt: new Date('2026-12-02T00:00:00.000Z'),
    };
    mockCreate.mockResolvedValue(response);

    await expect(
      service.createStandardReminder(5, {
        title: 'Submit report',
        content: 'Send the weekly report',
      }),
    ).resolves.toEqual(response);

    expect(mockSelect).toHaveBeenCalledWith(
      'id',
      'title',
      'content',
      'collectionId',
      'createdAt',
    );
    expect(mockCreate).toHaveBeenCalledWith({
      title: 'Submit report',
      content: 'Send the weekly report',
      collectionId: 5,
    });
    expect(mockQueryWhere).toHaveBeenCalledWith({ id: 5, userId: 1 });
  });

  it('does not create a standard reminder in another user’s collection', async () => {
    mockQueryFirst.mockResolvedValue(null);

    await expect(
      service.createStandardReminder(5, {
        title: 'Submit report',
        content: 'Send the weekly report',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('deletes a reminder by id', async () => {
    mockDelete.mockResolvedValue({ id: 7 });

    await expect(service.deleteReminder(7)).resolves.toBeUndefined();

    expect(mockWhere).toHaveBeenCalledWith({ id: 7 });
    expect(mockDelete).toHaveBeenCalledOnce();
  });

  it('throws NotFoundException when the reminder does not exist', async () => {
    mockDelete.mockResolvedValue(null);

    await expect(service.deleteReminder(404)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects localhost and private IP urls when fetching page title', async () => {
    await expect(
      service.getPageTitle('http://localhost:3000/test'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.getPageTitle('http://127.0.0.1/test'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.getPageTitle('http://192.168.1.1/test'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('extracts and decodes the HTML title from a public url', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        '<!doctype html><html><head><title>  Docs &amp; Guides &#39;26  </title></head></html>',
        {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        },
      ),
    );

    await expect(
      service.getPageTitle('https://93.184.216.34/docs'),
    ).resolves.toEqual({ title: "Docs & Guides '26" });
    expect(fetchSpy).toHaveBeenCalledOnce();
  });

  it('returns null title when the response is not html', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('{"ok":true}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    await expect(
      service.getPageTitle('https://93.184.216.34/data.json'),
    ).resolves.toEqual({ title: null });
  });
});
