import { Test, TestingModule } from '@nestjs/testing';
import { RemindersController } from './reminders.controller.js';
import { createQuickReminderSchema } from './reminders.schemas.js';
import { RemindersService, type QuickReminderResponse } from './reminders.service.js';

describe('RemindersController', () => {
  let controller: RemindersController;
  const mockRemindersService = {
    createQuickReminder: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [RemindersController],
      providers: [{ provide: RemindersService, useValue: mockRemindersService }],
    }).compile();

    controller = module.get<RemindersController>(RemindersController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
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

    await expect(controller.createQuickReminder(body)).resolves.toEqual(response);
    expect(mockRemindersService.createQuickReminder).toHaveBeenCalledWith(body);
  });
});

describe('createQuickReminderSchema', () => {
  const validReminder = {
    title: 'Call the dentist',
    content: 'Book an appointment',
    scheduledAt: '2026-12-03T10:00:00.000Z',
    quickReminderEmail: ' Alice@Example.COM ',
  };

  it('requires all quick reminder fields and normalizes the email', () => {
    const result = createQuickReminderSchema.safeParse(validReminder);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.quickReminderEmail).toBe('alice@example.com');
    }

    expect(
      createQuickReminderSchema.safeParse({
        title: validReminder.title,
        content: validReminder.content,
        quickReminderEmail: validReminder.quickReminderEmail,
      }).success,
    ).toBe(false);
  });

  it('rejects empty text, invalid email, and invalid scheduledAt', () => {
    expect(
      createQuickReminderSchema.safeParse({
        ...validReminder,
        title: '  ',
      }).success,
    ).toBe(false);
    expect(
      createQuickReminderSchema.safeParse({
        ...validReminder,
        quickReminderEmail: 'not-an-email',
      }).success,
    ).toBe(false);
    expect(
      createQuickReminderSchema.safeParse({
        ...validReminder,
        scheduledAt: 'next Tuesday',
      }).success,
    ).toBe(false);
  });
});
