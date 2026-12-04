import { Body, Controller, Post } from '@nestjs/common';
import { CollectionSchema, type CreateCollectionDto } from './collections.schemas.js';
import { CollectionsService, type CollectionResponse } from './collections.service.js';

@Controller('collections')
export class CollectionsController {
  constructor(private readonly collectionsService: CollectionsService) {}

  @Post()
  create(
    @Body({ schema: CollectionSchema }) body: CreateCollectionDto,
  ): Promise<CollectionResponse> {
    return this.collectionsService.create(body);
  }

}
