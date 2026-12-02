import { Body, Controller, Post } from '@nestjs/common';
import type { CreateQuickReminderDto } from './reminders.schemas.js';
import { createQuickReminderSchema } from './reminders.schemas.js';
import { RemindersService, type QuickReminderResponse } from './reminders.service.js';

@Controller('reminders')
export class RemindersController {
  constructor(private readonly remindersService: RemindersService) {}

  @Post()
  createQuickReminder(
    @Body({ schema: createQuickReminderSchema }) body: CreateQuickReminderDto,
  ): Promise<QuickReminderResponse> {
    return this.remindersService.createQuickReminder(body);
  }
}
