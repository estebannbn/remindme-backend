import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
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

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteCollection(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.collectionsService.deleteCollection(id);
  }
}
