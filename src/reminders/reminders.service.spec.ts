import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service.js';
import { RemindersService } from './reminders.service.js';

describe('RemindersService', () => {
  let service: RemindersService;
  const mockCreate = vi.fn();
  const mockSelect = vi.fn(() => ({ create: mockCreate }));
  const mockPrismaService = {
    orm: {
      public: {
        Reminder: {
          select: mockSelect,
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
      ],
    }).compile();

    service = module.get<RemindersService>(RemindersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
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
});
