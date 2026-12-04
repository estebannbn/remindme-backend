#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/093781255275a4de9ec68b2c026f24dbf01dd54f2cad0b8226e678e8dce3f331/contract';
import startContract from '../../snapshots/093781255275a4de9ec68b2c026f24dbf01dd54f2cad0b8226e678e8dce3f331/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/87decff932ed9ba7d3c14a0796e03a9cb8c2247cdcae70df4642df045f9b1050/contract';
import endContract from '../../snapshots/87decff932ed9ba7d3c14a0796e03a9cb8c2247cdcae70df4642df045f9b1050/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      ...this.renameColumn({ schema: 'public', table: 'Reminder', column: 'link', to: 'content' }),
      this.dropConstraint({
        schema: 'public',
        table: 'Reminder',
        constraint: 'Reminder_userId_fkey',
        kind: 'foreignKey',
      }),
      this.dropColumn({ schema: 'public', table: 'Reminder', column: 'message' }),
      this.dropIndex({
        schema: 'public',
        table: 'Reminder',
        index: 'Reminder_userId_idx_a489d58a',
      }),
      this.dropColumn({ schema: 'public', table: 'Reminder', column: 'userId' }),
      this.setDefault({
        schema: 'public',
        table: 'Collection',
        column: col('updatedAt', 'timestamptz(3)', {
          default: fn(sql`now()`),
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
        }),
      }),
      this.setNotNull({ schema: 'public', table: 'Reminder', column: 'content' }),
      this.addUnique({
        schema: 'public',
        table: 'Collection',
        constraint: 'Collection_userId_title_key',
        columns: ['userId', 'title'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
