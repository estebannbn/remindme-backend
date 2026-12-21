import {
  AuthenticationStorage,
  type MfaState,
  type SessionRecord,
  type SessionStore,
} from '@nestjs/authentication';
import { Injectable } from '@nestjs/common';
import type { Models } from '../prisma/contract.d.js';
import { PrismaService } from '../prisma/prisma.service.js';

type SessionRow = Models.public_Session;
type SessionMetadataValue = SessionRow['metadata'];

function isMfaState(value: string | null): value is MfaState {
  return value === 'pending' || value === 'verified';
}

function isMetadataRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

@Injectable()
export class PrismaSessionStore implements SessionStore {
  constructor(
    private readonly prisma: PrismaService,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ sessions: this });
  }

  async getSession(id: string): Promise<SessionRecord | undefined> {
    const row = await this.prisma.orm.public.Session.select(
      'id',
      'userId',
      'createdAt',
      'expiresAt',
      'lastActiveAt',
      'mfa',
      'metadata',
    )
      .where({ id })
      .first();

    return row ? this.toSessionRecord(row) : undefined;
  }

  async createSession(record: SessionRecord): Promise<void> {
    await this.prisma.orm.public.Session.where((s) =>
      s.expiresAt.lte(record.createdAt),
    ).deleteAll();

    await this.prisma.orm.public.Session.create({
      id: record.id,
      userId: record.userId,
      createdAt: record.createdAt,
      expiresAt: record.expiresAt,
      lastActiveAt: record.lastActiveAt,
      mfa: record.mfa ?? null,
      metadata: (record.metadata as SessionMetadataValue | undefined) ?? null,
    });
  }

  async touchSession(id: string, lastActiveAt: Date): Promise<void> {
    await this.prisma.orm.public.Session.where((s) => s.id.eq(id))
      .where((s) => s.lastActiveAt.lt(lastActiveAt))
      .updateAll({ lastActiveAt });
  }

  async deleteSession(id: string): Promise<boolean> {
    const deleted = await this.prisma.orm.public.Session.where({ id }).delete();
    return deleted !== null;
  }

  async listUserSessions(userId: string): Promise<SessionRecord[]> {
    const rows = await this.prisma.orm.public.Session.select(
      'id',
      'userId',
      'createdAt',
      'expiresAt',
      'lastActiveAt',
      'mfa',
      'metadata',
    )
      .where({ userId })
      .all()
      .toArray();

    return rows.map((row) => this.toSessionRecord(row));
  }

  async deleteUserSessions(userId: string): Promise<void> {
    await this.prisma.orm.public.Session.where({ userId }).deleteAll();
  }

  private toSessionRecord(row: SessionRow): SessionRecord {
    const record: SessionRecord = {
      id: row.id,
      userId: row.userId,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      lastActiveAt: row.lastActiveAt,
    };

    if (isMfaState(row.mfa)) {
      record.mfa = row.mfa;
    }

    if (isMetadataRecord(row.metadata)) {
      record.metadata = row.metadata;
    }

    return record;
  }
}
