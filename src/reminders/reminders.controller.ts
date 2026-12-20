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
  Ip,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Get,
  UseGuards,
} from '@nestjs/common';
import type {
  PageTitleQueryDto,
  QuickReminderDto,
  StandardReminderDto,
} from './reminders.schemas.js';
import {
  pageTitleQuerySchema,
  quickReminderSchema,
  standardReminderSchema,
} from './reminders.schemas.js';
import {
  RemindersService,
  type PageTitleResponse,
  type QuickReminderResponse,
  type StandardReminderResponse,
} from './reminders.service.js';

@Controller('reminders')
export class RemindersController {
  constructor(private readonly remindersService: RemindersService) { }

  @Get('quick')
  @UseGuards(AuthenticationGuard)
  @Authenticate({ providers: [SessionCookieProvider] })
  getRemindersByEmail(): Promise<QuickReminderResponse[]> {
    return this.remindersService.getRemindersByEmail();
  }

  @Get('page-title')
  getPageTitle(
    @Query({ schema: pageTitleQuerySchema }) query: PageTitleQueryDto,
  ): Promise<PageTitleResponse> {
    return this.remindersService.getPageTitle(query.url);
  }

  @Get(':collectionId')
  getRemindersByCollectionId(
    @Param('collectionId', ParseIntPipe) collectionId: number
  ): Promise<(QuickReminderResponse | StandardReminderResponse)[]> {
    return this.remindersService.getRemindersByCollectionId(collectionId);
  }

  @Post()
  @UseGuards(AuthenticationGuard)
  @Authenticate({ providers: [SessionCookieProvider], optional: true })
  createQuickReminder(
    @Body({ schema: quickReminderSchema }) body: QuickReminderDto,
    @Ip() ip?: string,
  ): Promise<QuickReminderResponse> {
    return this.remindersService.createQuickReminder(body, ip);
  }

  @Post(':collectionId')
  @UseGuards(AuthenticationGuard)
  @Authenticate({ providers: [SessionCookieProvider] })
  createStandardReminder(
    @Param('collectionId', ParseIntPipe) collectionId: number,
    @Body({ schema: standardReminderSchema }) body: StandardReminderDto,
  ): Promise<StandardReminderResponse> {
    return this.remindersService.createStandardReminder(collectionId, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteReminder(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.remindersService.deleteReminder(id);
  }
}
