import { Test, TestingModule } from '@nestjs/testing';
import { CollectionsService, type CollectionResponse } from './collections.service.js';
import { CollectionsController } from './collections.controller.js';
import type { CreateCollectionDto } from './collections.schemas.js';

describe('CollectionsController', () => {
  let controller: CollectionsController;
  const createMock = vi.fn<CollectionsService['create']>();

  beforeEach(async () => {
    vi.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CollectionsController],
      providers: [{ provide: CollectionsService, useValue: { create: createMock } }],
    }).compile();

    controller = module.get<CollectionsController>(CollectionsController);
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
      scheduledAt: new Date(body.scheduledAt),
      createdAt: new Date('2026-12-03T00:00:00.000Z'),
      updatedAt: new Date('2026-12-03T00:00:00.000Z'),
    };
    createMock.mockResolvedValue(response);

    await expect(controller.create(body)).resolves.toEqual(response);
    expect(createMock).toHaveBeenCalledWith(body);
  });
});
