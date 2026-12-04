import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import type { QuickReminderDto, StandardReminderDto } from './reminders.schemas.js';
import {
  quickReminderSchema,
  standardReminderSchema,
} from './reminders.schemas.js';
import {
  RemindersService,
  type QuickReminderResponse,
  type StandardReminderResponse,
} from './reminders.service.js';

@Controller('reminders')
export class RemindersController {
  constructor(private readonly remindersService: RemindersService) {}

  @Post()
  createQuickReminder(
    @Body({ schema: quickReminderSchema }) body: QuickReminderDto,
  ): Promise<QuickReminderResponse> {
    return this.remindersService.createQuickReminder(body);
  }

  @Post(':idCollection')
  createStandardReminder(
    @Body({ schema: standardReminderSchema }) body: StandardReminderDto,
  ): Promise<StandardReminderResponse> {
    return this.remindersService.createStandardReminder(body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteReminder(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.remindersService.deleteReminder(id);
  }
}
