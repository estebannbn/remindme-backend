import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  sendCollectionReminderEmail,
  sendQuickReminderEmail,
} from '../utils/mailServices.js';
import { ReminderSchedulerService } from './reminder-scheduler.service.js';

vi.mock('../utils/mailServices.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../utils/mailServices.js')>();
  return {
    ...actual,
    sendQuickReminderEmail: vi.fn(),
    sendCollectionReminderEmail: vi.fn(),
  };
});

describe('ReminderSchedulerService', () => {
  let service: ReminderSchedulerService;
  const reminderToArrayMock = vi.fn();
  const reminderWhereChain = {
    where: vi.fn(),
    all: vi.fn(() => ({ toArray: reminderToArrayMock })),
  };
  reminderWhereChain.where.mockReturnValue(reminderWhereChain);
  const reminderUpdateMock = vi.fn();
  const reminderWhereMock = vi.fn((arg: unknown) => {
    if (typeof arg === 'object' && arg !== null && 'id' in arg) {
      return { update: reminderUpdateMock };
    }
    return reminderWhereChain;
  });
  const reminderSelectMock = vi.fn(() => ({ where: reminderWhereChain.where }));

  const collectionToArrayMock = vi.fn();
  const collectionWhereChain = {
    where: vi.fn(),
    all: vi.fn(() => ({ toArray: collectionToArrayMock })),
  };
  collectionWhereChain.where.mockReturnValue(collectionWhereChain);
  const collectionIncludeMock = vi.fn(() => ({
    where: collectionWhereChain.where,
  }));
  const collectionUpdateMock = vi.fn();
  const collectionWhereMock = vi.fn((arg: unknown) => {
    if (typeof arg === 'object' && arg !== null && 'id' in arg) {
      return { update: collectionUpdateMock };
    }
    return collectionWhereChain;
  });
  const collectionSelectMock = vi.fn(() => ({
    include: collectionIncludeMock,
  }));

  const mockPrismaService = {
    orm: {
      public: {
        Reminder: {
          select: reminderSelectMock,
          where: reminderWhereMock,
        },
        Collection: {
          select: collectionSelectMock,
          where: collectionWhereMock,
        },
      },
    },
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    reminderWhereChain.where.mockReturnValue(reminderWhereChain);
    collectionWhereChain.where.mockReturnValue(collectionWhereChain);
    vi.mocked(sendQuickReminderEmail).mockResolvedValue({ id: 'q-mail' });
    vi.mocked(sendCollectionReminderEmail).mockResolvedValue({ id: 'c-mail' });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReminderSchedulerService,
        { provide: PrismaService, useValue: mockPrismaService },
      ],
    }).compile();

    service = module.get<ReminderSchedulerService>(ReminderSchedulerService);
  });

  it('sends emails for due unchecked quick reminders and collections and marks them checked', async () => {
    const now = new Date('2026-12-16T21:35:00.000Z');
    reminderToArrayMock.mockResolvedValue([
      {
        id: 11,
        title: 'Quick task',
        content: 'https://example.com/task',
        quickReminderEmail: 'quick@example.com',
      },
    ]);
    collectionToArrayMock.mockResolvedValue([
      {
        id: 5,
        title: 'Estudio',
        description: 'Apuntes',
        user: { id: 1, email: 'owner@example.com' },
      },
    ]);
    reminderUpdateMock.mockResolvedValue({ id: 11 });
    collectionUpdateMock.mockResolvedValue({ id: 5 });

    await service.processDueReminders(now);

    expect(reminderWhereChain.where).toHaveBeenCalledWith({ checked: false });
    expect(collectionWhereChain.where).toHaveBeenCalledWith({ checked: false });

    const isNotNullMock = vi.fn();
    const lteMock = vi.fn();
    const reminderCallbacks = reminderWhereChain.where.mock.calls
      .slice(1)
      .map((call) => call[0] as (r: unknown) => unknown);
    reminderCallbacks[0]?.({ scheduledAt: { isNotNull: isNotNullMock } });
    reminderCallbacks[1]?.({ scheduledAt: { lte: lteMock } });
    reminderCallbacks[2]?.({ quickReminderEmail: { isNotNull: isNotNullMock } });
    expect(isNotNullMock).toHaveBeenCalledTimes(2);
    expect(lteMock).toHaveBeenCalledWith(now);

    const collectionLteMock = vi.fn();
    const collectionCallback = collectionWhereChain.where.mock.calls[1]?.[0] as
      | ((c: unknown) => unknown)
      | undefined;
    collectionCallback?.({ scheduledAt: { lte: collectionLteMock } });
    expect(collectionLteMock).toHaveBeenCalledWith(now);

    expect(sendQuickReminderEmail).toHaveBeenCalledWith({
      to: 'quick@example.com',
      title: 'Quick task',
      content: 'https://example.com/task',
    });
    expect(reminderWhereMock).toHaveBeenCalledWith({ id: 11 });
    expect(reminderUpdateMock).toHaveBeenCalledWith({ checked: true });

    expect(sendCollectionReminderEmail).toHaveBeenCalledWith({
      to: 'owner@example.com',
      title: 'Estudio',
      description: 'Apuntes',
      collectionId: 5,
    });
    expect(collectionWhereMock).toHaveBeenCalledWith({ id: 5 });
    expect(collectionUpdateMock).toHaveBeenCalledWith({ checked: true });
  });

  it('keeps checked false when email delivery fails so it can retry next minute', async () => {
    reminderToArrayMock.mockResolvedValue([
      {
        id: 11,
        title: 'First',
        content: 'Will fail',
        quickReminderEmail: 'fail@example.com',
      },
      {
        id: 12,
        title: 'Second',
        content: 'Will succeed',
        quickReminderEmail: 'ok@example.com',
      },
    ]);
    collectionToArrayMock.mockResolvedValue([]);
    vi.mocked(sendQuickReminderEmail)
      .mockRejectedValueOnce(new Error('Resend error'))
      .mockResolvedValueOnce({ id: 'q-mail-2' });
    reminderUpdateMock.mockResolvedValue({ id: 12 });

    await service.processDueReminders(new Date('2026-12-16T21:35:00.000Z'));

    expect(reminderWhereMock).not.toHaveBeenCalledWith({ id: 11 });
    expect(reminderWhereMock).toHaveBeenCalledWith({ id: 12 });
    expect(reminderUpdateMock).toHaveBeenCalledTimes(1);
    expect(reminderUpdateMock).toHaveBeenCalledWith({ checked: true });
  });
});
