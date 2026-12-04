import { z } from 'zod';

export const quickReminderSchema = z.object({
  title: z.string().trim().min(1).max(100),
  content: z.string().trim().min(1),
  scheduledAt: z.iso.datetime({ offset: true }),
  quickReminderEmail: z.string().trim().toLowerCase().pipe(z.email())
});

export const standardReminderSchema = z.object({
  collectionId: z.number().int().positive(),
  title: z.string().trim().min(1).max(100),
  content: z.string().trim().min(1)
});

export type QuickReminderDto = z.infer<typeof quickReminderSchema>;
export type StandardReminderDto = z.infer<typeof standardReminderSchema>;