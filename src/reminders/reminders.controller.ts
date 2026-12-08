import {
  AuthenticationGuard,
  Authenticate,
  SessionCookieProvider,
} from '@nestjs/authentication';
import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Get,
  UseGuards,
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

  @Get('quick')
  @UseGuards(AuthenticationGuard)
  @Authenticate({ providers: [SessionCookieProvider] })
  getRemindersByEmail(): Promise<QuickReminderResponse[]> {
    return this.remindersService.getRemindersByEmail();
  }

  @Get(':collectionId')
  getRemindersByCollectionId(
    @Param('collectionId', ParseIntPipe) collectionId: number
  ): Promise<(QuickReminderResponse | StandardReminderResponse)[]> {
    return this.remindersService.getRemindersByCollectionId(collectionId);
  }

  @Post()
  createQuickReminder(
    @Body({ schema: quickReminderSchema }) body: QuickReminderDto,
  ): Promise<QuickReminderResponse> {
    return this.remindersService.createQuickReminder(body);
  }

  @Post(':collectionId')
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
