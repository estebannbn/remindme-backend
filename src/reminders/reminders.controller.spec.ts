import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { RemindersController } from './reminders.controller.js';
import { quickReminderSchema, standardReminderSchema } from './reminders.schemas.js';
import {
  RemindersService,
  type QuickReminderResponse,
  type StandardReminderResponse,
} from './reminders.service.js';

describe('RemindersController', () => {
  let controller: RemindersController;
  let moduleRef: TestingModule;
  const mockRemindersService = {
    createQuickReminder: vi.fn(),
    createStandardReminder: vi.fn(),
    deleteReminder: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    moduleRef = await Test.createTestingModule({
      controllers: [RemindersController],
      providers: [{ provide: RemindersService, useValue: mockRemindersService }],
    }).compile();

    controller = moduleRef.get<RemindersController>(RemindersController);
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

  it('creates a standard reminder with the request body', async () => {
    const response: StandardReminderResponse = {
      id: 2,
      title: 'Submit report',
      content: 'Send the weekly report',
      collectionId: 5,
      createdAt: new Date('2026-12-02T00:00:00.000Z'),
    };
    const body = {
      collectionId: 5,
      title: 'Submit report',
      content: 'Send the weekly report',
    };
    mockRemindersService.createStandardReminder.mockResolvedValue(response);

    await expect(controller.createStandardReminder(body)).resolves.toEqual(response);
    expect(mockRemindersService.createStandardReminder).toHaveBeenCalledWith(body);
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
});

describe('quickReminderSchema', () => {
  const validReminder = {
    title: 'Call the dentist',
    content: 'Book an appointment',
    scheduledAt: '2026-12-03T10:00:00.000Z',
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
  });
});

describe('standardReminderSchema', () => {
  const validReminder = {
    collectionId: 5,
    title: 'Submit report',
    content: 'Send the weekly report',
  };

  it('requires a positive collection id and non-empty reminder text', () => {
    expect(
      standardReminderSchema.safeParse(validReminder).success,
    ).toBe(true);

    expect(
      standardReminderSchema.safeParse({ ...validReminder, collectionId: 0 }).success,
    ).toBe(false);

    expect(
      standardReminderSchema.safeParse({
        title: validReminder.title,
        content: validReminder.content,
      }).success,
    ).toBe(false);

    expect(
      standardReminderSchema.safeParse({
        ...validReminder,
        collectionId: null,
      }).success,
    ).toBe(false);
  });
});
