import { AuthenticationContext } from '@nestjs/authentication';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { UserResponse } from '../users/users.service.js';
import type { QuickReminderDto, StandardReminderDto } from './reminders.schemas.js';

export interface QuickReminderResponse {
  id: number;
  title: string;
  content: string;
  scheduledAt: Date | null;
  quickReminderEmail: string | null;
  quickReminderConfirm: boolean;
  createdAt: Date;
}

export interface StandardReminderResponse {
  id: number;
  title: string;
  content: string;
  collectionId: number | null;
  createdAt: Date;
}

@Injectable()
export class RemindersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authenticationContext: AuthenticationContext<UserResponse>,
  ) {}

  getRemindersByCollectionId(collectionId: number): Promise<(StandardReminderResponse)[]> {
    return this.prisma.orm.public.Reminder
      .select(
        'id',
        'title',
        'content',
        'collectionId',
        'createdAt',
      )
      .where({ collectionId })
      .all()
      .toArray();
  }

  getRemindersByEmail(): Promise<QuickReminderResponse[]> {
    const { email } = this.authenticationContext.requireUser();

    return this.prisma.orm.public.Reminder
      .select(
        'id',
        'title',
        'content',
        'scheduledAt',
        'quickReminderEmail',
        'quickReminderConfirm',
        'createdAt',
      )
      .where({ quickReminderEmail: email })
      .all()
      .toArray();
  }

  createQuickReminder(dto: QuickReminderDto): Promise<QuickReminderResponse> {
    return this.prisma.orm.public.Reminder
      .select(
        'id',
        'title',
        'content',
        'scheduledAt',
        'quickReminderEmail',
        'quickReminderConfirm',
        'createdAt',
      )
      .create({
        title: dto.title,
        content: dto.content,
        scheduledAt: new Date(dto.scheduledAt),
        quickReminderEmail: dto.quickReminderEmail,
      });
  }

  createStandardReminder(dto: StandardReminderDto): Promise<StandardReminderResponse> {
    return this.prisma.orm.public.Reminder
      .select(
        'id',
        'title',
        'content',
        'collectionId',
        'createdAt',
      )
      .create({
        title: dto.title,
        content: dto.content,
        collectionId: dto.collectionId,
      });
  }

  async deleteReminder(id: number): Promise<void> {
    const deleted = await this.prisma.orm.public.Reminder
      .where({ id })
      .delete();

    if (deleted === null) {
      throw new NotFoundException(`Reminder with id ${id} not found`);
    }
  }
}
