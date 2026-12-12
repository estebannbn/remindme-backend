import { AuthenticationContext } from '@nestjs/authentication';
import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { UserResponse } from '../users/users.service.js';
import { CollectionsService } from './collections.service.js';

describe('CollectionsService', () => {
  let service: CollectionsService;
  const createMock = vi.fn();
  const listToArrayMock = vi.fn();
  const listAllMock = vi.fn(() => ({ toArray: listToArrayMock }));
  const listOrderByMock = vi.fn(() => ({ all: listAllMock }));
  const findFirstMock = vi.fn();
  const queryWhereMock = vi.fn(() => ({
    orderBy: listOrderByMock,
    first: findFirstMock,
  }));
  const selectMock = vi.fn(() => ({
    create: createMock,
    where: queryWhereMock,
  }));
  const deleteCollectionMock = vi.fn();
  const deleteAllRemindersMock = vi.fn();
  const collectionWhereMock = vi.fn(() => ({ delete: deleteCollectionMock }));
  const reminderWhereMock = vi.fn(() => ({
    deleteAll: deleteAllRemindersMock,
  }));
  const mockAuthenticationContext = {
    requireUser: vi.fn((): UserResponse => ({
      id: 1,
      email: 'alice@example.com',
      userConfirm: true,
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
    })),
  };
  const transactionClient = {
    orm: {
      public: {
        Collection: { where: collectionWhereMock },
        Reminder: { where: reminderWhereMock },
      },
    },
  };
  const transactionMock = vi.fn(
    (work: (tx: typeof transactionClient) => Promise<void>) =>
      work(transactionClient),
  );
  const mockPrismaService = {
    orm: {
      public: {
        Collection: {
          select: selectMock,
          where: collectionWhereMock,
        },
      },
    },
    client: {
      transaction: transactionMock,
    },
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CollectionsService,
        { provide: PrismaService, useValue: mockPrismaService },
        {
          provide: AuthenticationContext,
          useValue: mockAuthenticationContext,
        },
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
    expect(mockAuthenticationContext.requireUser).toHaveBeenCalledOnce();
  });

  it('uses an empty description when it is omitted', async () => {
    createMock.mockResolvedValue({});

    await service.create({
      title: 'Work',
      scheduledAt: '2026-12-10T09:00:00.000Z',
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
      }),
    ).rejects.toBe(error);
  });

  it('deletes reminders and the collection atomically', async () => {
    deleteAllRemindersMock.mockResolvedValue(undefined);
    deleteCollectionMock.mockResolvedValue({ id: 7 });

    await expect(service.deleteCollection(7)).resolves.toBeUndefined();

    expect(transactionMock).toHaveBeenCalledOnce();
    expect(reminderWhereMock).toHaveBeenCalledWith({ collectionId: 7 });
    expect(deleteAllRemindersMock).toHaveBeenCalledOnce();
    expect(collectionWhereMock).toHaveBeenCalledWith({ id: 7 });
    expect(deleteCollectionMock).toHaveBeenCalledOnce();
  });

  it('throws NotFoundException when the collection does not exist', async () => {
    deleteAllRemindersMock.mockResolvedValue(undefined);
    deleteCollectionMock.mockResolvedValue(null);

    await expect(service.deleteCollection(404)).rejects.toThrow(
      'Collection with id 404 not found',
    );
  });

  it('lists collections for the authenticated session user ordered by createdAt', async () => {
    const response = [
      {
        id: 2,
        title: 'Estudio',
        description: '',
        scheduledAt: new Date('2027-02-19T22:00:00.000Z'),
        userId: 1,
        createdAt: new Date('2026-12-05T00:00:00.000Z'),
        updatedAt: new Date('2026-12-05T00:00:00.000Z'),
      },
    ];
    listToArrayMock.mockResolvedValue(response);

    await expect(service.findBySessionUser('newest')).resolves.toEqual(response);

    expect(mockAuthenticationContext.requireUser).toHaveBeenCalledOnce();
    expect(queryWhereMock).toHaveBeenCalledWith({ userId: 1 });
    expect(listOrderByMock).toHaveBeenCalledOnce();

    const descMock = vi.fn();
    const ascMock = vi.fn();
    const orderCallback = listOrderByMock.mock.calls[0]?.[0] as
      | ((c: { createdAt: { desc: () => unknown; asc: () => unknown } }) => unknown)
      | undefined;
    orderCallback?.({ createdAt: { desc: descMock, asc: ascMock } });
    expect(descMock).toHaveBeenCalledOnce();
    expect(ascMock).not.toHaveBeenCalled();

    listOrderByMock.mockClear();
    await service.findBySessionUser('oldest');
    const ascCallback = listOrderByMock.mock.calls[0]?.[0] as
      | ((c: { createdAt: { desc: () => unknown; asc: () => unknown } }) => unknown)
      | undefined;
    ascCallback?.({ createdAt: { desc: descMock, asc: ascMock } });
    expect(ascMock).toHaveBeenCalledOnce();
  });

  it('finds a single collection owned by the authenticated session user', async () => {
    const response = {
      id: 3,
      title: 'Futbol',
      description: 'Partidos',
      scheduledAt: new Date('2027-11-02T21:45:00.000Z'),
      userId: 1,
      createdAt: new Date('2026-12-05T00:00:00.000Z'),
      updatedAt: new Date('2026-12-05T00:00:00.000Z'),
    };
    findFirstMock.mockResolvedValue(response);

    await expect(service.findOneBySessionUser(3)).resolves.toEqual(response);
    expect(queryWhereMock).toHaveBeenCalledWith({ id: 3, userId: 1 });

    findFirstMock.mockResolvedValue(null);
    await expect(service.findOneBySessionUser(99)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
