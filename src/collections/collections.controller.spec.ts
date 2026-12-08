import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { CollectionsService, type CollectionResponse } from './collections.service.js';
import { CollectionsController } from './collections.controller.js';
import type { CreateCollectionDto } from './collections.schemas.js';

describe('CollectionsController', () => {
  let controller: CollectionsController;
  let moduleRef: TestingModule;
  const createMock = vi.fn<CollectionsService['create']>();
  const deleteCollectionMock = vi.fn<CollectionsService['deleteCollection']>();

  beforeEach(async () => {
    vi.clearAllMocks();
    moduleRef = await Test.createTestingModule({
      controllers: [CollectionsController],
      providers: [
        {
          provide: CollectionsService,
          useValue: {
            create: createMock,
            deleteCollection: deleteCollectionMock,
          },
        },
      ],
    }).compile();

    controller = moduleRef.get<CollectionsController>(CollectionsController);
  });

  it('delegates collection creation to the service', async () => {
    const body: CreateCollectionDto = {
      title: 'Work',
      description: 'Work reminders',
      scheduledAt: '2026-12-10T09:00:00.000Z',
      userId: 1,
    };
    const response: CollectionResponse = {
      id: 2,
      ...body,
      description: body.description ?? '',
      scheduledAt: new Date(body.scheduledAt),
      createdAt: new Date('2026-12-03T00:00:00.000Z'),
      updatedAt: new Date('2026-12-03T00:00:00.000Z'),
    };
    createMock.mockResolvedValue(response);

    await expect(controller.create(body)).resolves.toEqual(response);
    expect(createMock).toHaveBeenCalledWith(body);
  });

  it('delegates collection deletion to the service', async () => {
    deleteCollectionMock.mockResolvedValue(undefined);

    await expect(controller.deleteCollection(7)).resolves.toBeUndefined();
    expect(deleteCollectionMock).toHaveBeenCalledWith(7);
  });

  it('exposes DELETE /collections/:id with a 204 response and validates the id', async () => {
    deleteCollectionMock.mockResolvedValue(undefined);

    const app = moduleRef.createNestApplication();
    try {
      await app.init();

      await request(app.getHttpServer()).delete('/collections/7').expect(204);
      expect(deleteCollectionMock).toHaveBeenCalledWith(7);

      await request(app.getHttpServer())
        .delete('/collections/not-an-id')
        .expect(400);
      expect(deleteCollectionMock).toHaveBeenCalledTimes(1);
    } finally {
      await app.close();
    }
  });
});
