import {
  AuthenticationGuard,
  Authenticate,
  SessionCookieProvider,
} from '@nestjs/authentication';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  CollectionSchema,
  listCollectionsQuerySchema,
  type CreateCollectionDto,
  type ListCollectionsQueryDto,
} from './collections.schemas.js';
import { CollectionsService, type CollectionResponse } from './collections.service.js';

@Controller('collections')
export class CollectionsController {
  constructor(private readonly collectionsService: CollectionsService) {}

  @Get()
  @UseGuards(AuthenticationGuard)
  @Authenticate({ providers: [SessionCookieProvider] })
  getMyCollections(
    @Query({ schema: listCollectionsQuerySchema }) query: ListCollectionsQueryDto,
  ): Promise<CollectionResponse[]> {
    return this.collectionsService.findBySessionUser(query.sort);
  }

  @Get(':id')
  @UseGuards(AuthenticationGuard)
  @Authenticate({ providers: [SessionCookieProvider] })
  getCollectionById(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<CollectionResponse> {
    return this.collectionsService.findOneBySessionUser(id);
  }

  @Post()
  @UseGuards(AuthenticationGuard)
  @Authenticate({ providers: [SessionCookieProvider] })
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
