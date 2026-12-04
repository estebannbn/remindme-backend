import { ConflictException, Injectable } from '@nestjs/common';
import { isPostgresUniqueViolation } from '../prisma/is-postgres-unique-violation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateCollectionDto } from './collections.schemas.js';

export interface CollectionResponse {
  id: number;
  title: string;
  description: string;
  scheduledAt: Date;
  userId: number;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class CollectionsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateCollectionDto): Promise<CollectionResponse> {
    try {
      return await this.prisma.orm.public.Collection.select(
        'id',
        'title',
        'description',
        'scheduledAt',
        'userId',
        'createdAt',
        'updatedAt',
      ).create({
        title: dto.title,
        description: dto.description ?? '',
        scheduledAt: new Date(dto.scheduledAt),
        userId: dto.userId,
      });
    } catch (error) {
      if (isPostgresUniqueViolation(error)) {
        throw new ConflictException(
          `Collection "${dto.title}" already exists for user ${dto.userId}`,
        );
      }
      throw error;
    }
  }
}
