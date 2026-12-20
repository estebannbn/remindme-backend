import { AuthenticationContext } from '@nestjs/authentication';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isPostgresUniqueViolation } from '../prisma/is-postgres-unique-violation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { UserResponse } from '../users/users.service.js';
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
  constructor(
    private readonly prisma: PrismaService,
    private readonly authenticationContext: AuthenticationContext<UserResponse>,
  ) {}

  findBySessionUser(
    sort: 'newest' | 'oldest' = 'newest',
  ): Promise<CollectionResponse[]> {
    const { id: userId } = this.authenticationContext.requireUser();

    return this.prisma.orm.public.Collection.select(
      'id',
      'title',
      'description',
      'scheduledAt',
      'userId',
      'createdAt',
      'updatedAt',
    )
      .where({ userId })
      .orderBy((c) => (sort === 'oldest' ? c.createdAt.asc() : c.createdAt.desc()))
      .all()
      .toArray();
  }

  async findOneBySessionUser(id: number): Promise<CollectionResponse> {
    const { id: userId } = this.authenticationContext.requireUser();

    const collection = await this.prisma.orm.public.Collection.select(
      'id',
      'title',
      'description',
      'scheduledAt',
      'userId',
      'createdAt',
      'updatedAt',
    )
      .where({ id, userId })
      .first();

    if (!collection) {
      throw new NotFoundException(`Collection with id ${id} not found`);
    }

    return collection;
  }

  async create(dto: CreateCollectionDto): Promise<CollectionResponse> {
    const { id: userId } = this.authenticationContext.requireUser();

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
        userId,
      });
    } catch (error) {
      if (isPostgresUniqueViolation(error)) {
        throw new ConflictException(
          `Collection "${dto.title}" already exists for user ${userId}`,
        );
      }
      throw error;
    }
  }

  async deleteCollection(id: number): Promise<void> {
    await this.prisma.client.transaction(async (tx) => {
      await tx.orm.public.Reminder.where({ collectionId: id }).deleteAll();
      const deleted = await tx.orm.public.Collection.where({ id }).delete();

      if (deleted === null) {
        throw new NotFoundException(`Collection with id ${id} not found`);
      }
    });
  }
}
