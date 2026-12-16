import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  sendCollectionReminderEmail,
  sendQuickReminderEmail,
} from '../utils/mailServices.js';

@Injectable()
export class ReminderSchedulerService {
  private readonly logger = new Logger(ReminderSchedulerService.name);
  private isProcessing = false;

  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  handleDueRemindersCron(): Promise<void> {
    return this.processDueReminders();
  }

  async processDueReminders(now: Date = new Date()): Promise<void> {
    if (this.isProcessing) {
      return;
    }

    this.isProcessing = true;
    try {
      await this.processDueQuickReminders(now);
      await this.processDueCollections(now);
    } finally {
      this.isProcessing = false;
    }
  }

  private async processDueQuickReminders(now: Date): Promise<void> {
    const dueReminders = await this.prisma.orm.public.Reminder.select(
      'id',
      'title',
      'content',
      'quickReminderEmail',
    )
      .where({ checked: false })
      .where((r) => r.scheduledAt.isNotNull())
      .where((r) => r.scheduledAt.lte(now))
      .where((r) => r.quickReminderEmail.isNotNull())
      .all()
      .toArray();

    for (const reminder of dueReminders) {
      if (!reminder.quickReminderEmail) continue;

      try {
        await sendQuickReminderEmail({
          to: reminder.quickReminderEmail,
          title: reminder.title,
          content: reminder.content,
        });
        await this.prisma.orm.public.Reminder.where({ id: reminder.id }).update({
          checked: true,
        });
      } catch (error) {
        this.logger.error(
          `Failed to send quick reminder ${reminder.id}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  private async processDueCollections(now: Date): Promise<void> {
    const dueCollections = await this.prisma.orm.public.Collection.select(
      'id',
      'title',
      'description',
    )
      .include('user', (u) => u.select('id', 'email'))
      .where({ checked: false })
      .where((c) => c.scheduledAt.lte(now))
      .all()
      .toArray();

    for (const collection of dueCollections) {
      const recipientEmail = collection.user?.email;
      if (!recipientEmail) continue;

      try {
        await sendCollectionReminderEmail({
          to: recipientEmail,
          title: collection.title,
          description: collection.description,
          collectionId: collection.id,
        });
        await this.prisma.orm.public.Collection.where({
          id: collection.id,
        }).update({
          checked: true,
        });
      } catch (error) {
        this.logger.error(
          `Failed to send collection reminder ${collection.id}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }
}
