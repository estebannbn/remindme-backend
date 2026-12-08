import { AuthenticationContext } from '@nestjs/authentication';
import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { UserResponse } from '../users/users.service.js';
import { RemindersService } from './reminders.service.js';

describe('RemindersService', () => {
  let service: RemindersService;
  const mockCreate = vi.fn();
  const mockQueryToArray = vi.fn();
  const mockQueryAll = vi.fn(() => ({ toArray: mockQueryToArray }));
  const mockQueryWhere = vi.fn(() => ({ all: mockQueryAll }));
  const mockAuthenticationContext = {
    requireUser: vi.fn((): UserResponse => ({
      id: 1,
      email: 'alice@example.com',
      userConfirm: true,
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
    })),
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
      },
    },
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RemindersService,
        { provide: PrismaService, useValue: mockPrismaService },
        {
          provide: AuthenticationContext,
          useValue: mockAuthenticationContext,
        },
      ],
    }).compile();

    service = module.get<RemindersService>(RemindersService);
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

  it('persists quick reminder fields and converts scheduledAt to a Date', async () => {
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
      service.createStandardReminder({
        collectionId: 5,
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
});
