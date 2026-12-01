import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { db } from './db.js';

@Injectable()
export class PrismaService implements OnModuleDestroy {
  readonly orm = db.orm;
  readonly sql = db.sql;
  readonly raw = db.raw;
  readonly client = db;

  async onModuleDestroy(): Promise<void> {
    await db.close();
  }
}
