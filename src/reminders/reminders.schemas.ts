import { z } from 'zod';
import { isNotPastMinute } from '../utils/dateTime.js';

export const quickReminderSchema = z.object({
  title: z.string().trim().min(1).max(100),
  content: z.string().trim().min(1),
  scheduledAt: z.iso
    .datetime({ offset: true })
    .refine(isNotPastMinute, { message: 'scheduledAt cannot be in the past' }),
  quickReminderEmail: z.string().trim().toLowerCase().pipe(z.email()),
  turnstileToken: z.string().trim().min(1).optional(),
});

export const standardReminderSchema = z.object({
  title: z.string().trim().min(1).max(100),
  content: z.string().trim().min(1)
});

export const pageTitleQuerySchema = z.object({
  url: z.string().trim().pipe(z.url({ protocol: /^https?$/ })),
});

export type QuickReminderDto = z.infer<typeof quickReminderSchema>;
export type StandardReminderDto = z.infer<typeof standardReminderSchema>;
export type PageTitleQueryDto = z.infer<typeof pageTitleQuerySchema>;