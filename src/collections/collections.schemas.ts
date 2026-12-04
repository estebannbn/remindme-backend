import { z } from 'zod';

export const CollectionSchema = z.object({
  title: z.string().min(1, 'Collection title is required'),
  description: z.string().optional(),
  scheduledAt: z.iso.datetime({ offset: true }),
  userId: z.number('User ID must be an integer number').int().positive(),
});

export type CreateCollectionDto = z.infer<typeof CollectionSchema>;