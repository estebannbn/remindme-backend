import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateQuickReminderDto } from './reminders.schemas.js';

export interface QuickReminderResponse {
  id: number;
  title: string;
  content: string;
  scheduledAt: Date | null;
  quickReminderEmail: string | null;
  quickReminderConfirm: boolean;
  createdAt: Date;
}

@Injectable()
export class RemindersService {
  constructor(private readonly prisma: PrismaService) {}

  createQuickReminder(dto: CreateQuickReminderDto): Promise<QuickReminderResponse> {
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
}
