import { z } from 'zod';

export const createQuickReminderSchema = z.object({
  title: z.string().trim().min(1).max(100),
  content: z.string().trim().min(1),
  scheduledAt: z.iso.datetime({ offset: true }),
  quickReminderEmail: z.string().trim().toLowerCase().pipe(z.email()),
});

export type CreateQuickReminderDto = z.infer<typeof createQuickReminderSchema>;