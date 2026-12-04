import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CollectionsService } from './collections.service.js';

describe('CollectionsService', () => {
  let service: CollectionsService;
  const createMock = vi.fn();
  const selectMock = vi.fn(() => ({ create: createMock }));
  const mockPrismaService = {
    orm: {
      public: {
        Collection: {
          select: selectMock,
        },
      },
    },
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CollectionsService,
        { provide: PrismaService, useValue: mockPrismaService },
      ],
    }).compile();

    service = module.get<CollectionsService>(CollectionsService);
  });

  it('creates a collection with the supplied fields and a Date scheduledAt', async () => {
    const response = {
      id: 2,
      title: 'Work',
      description: 'Work reminders',
      scheduledAt: new Date('2026-12-10T09:00:00.000Z'),
      userId: 1,
      createdAt: new Date('2026-12-03T00:00:00.000Z'),
      updatedAt: new Date('2026-12-03T00:00:00.000Z'),
    };
    createMock.mockResolvedValue(response);

    await expect(
      service.create({
        title: 'Work',
        description: 'Work reminders',
        scheduledAt: '2026-12-10T09:00:00.000Z',
        userId: 1,
      }),
    ).resolves.toEqual(response);

    expect(selectMock).toHaveBeenCalledWith(
      'id',
      'title',
      'description',
      'scheduledAt',
      'userId',
      'createdAt',
      'updatedAt',
    );
    expect(createMock).toHaveBeenCalledWith({
      title: 'Work',
      description: 'Work reminders',
      scheduledAt: new Date('2026-12-10T09:00:00.000Z'),
      userId: 1,
    });
  });

  it('uses an empty description when it is omitted', async () => {
    createMock.mockResolvedValue({});

    await service.create({
      title: 'Work',
      scheduledAt: '2026-12-10T09:00:00.000Z',
      userId: 1,
    });

    expect(createMock).toHaveBeenCalledWith({
      title: 'Work',
      description: '',
      scheduledAt: new Date('2026-12-10T09:00:00.000Z'),
      userId: 1,
    });
  });

  it('throws ConflictException when the same user already has a collection with that title', async () => {
    createMock.mockRejectedValue({ kind: 'sql_query', sqlState: '23505' });

    await expect(
      service.create({
        title: 'Work',
        scheduledAt: '2026-12-10T09:00:00.000Z',
        userId: 1,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rethrows errors that are not unique violations', async () => {
    const error = new Error('Database unavailable');
    createMock.mockRejectedValue(error);

    await expect(
      service.create({
        title: 'Work',
        scheduledAt: '2026-12-10T09:00:00.000Z',
        userId: 1,
      }),
    ).rejects.toBe(error);
  });
});
