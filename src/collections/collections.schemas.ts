import { z } from 'zod';
import { isNotPastMinute } from '../utils/dateTime.js';

export const CollectionSchema = z.object({
  title: z.string().trim().min(1, 'Collection title is required'),
  description: z.string().trim().optional(),
  scheduledAt: z.iso
    .datetime({ offset: true })
    .refine(isNotPastMinute, { message: 'scheduledAt cannot be in the past' }),
});

export const listCollectionsQuerySchema = z.object({
  sort: z.enum(['newest', 'oldest']).default('newest'),
});

export type CreateCollectionDto = z.infer<typeof CollectionSchema>;
export type ListCollectionsQueryDto = z.infer<typeof listCollectionsQuerySchema>;