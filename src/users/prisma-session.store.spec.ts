import { AuthenticationStorage } from '@nestjs/authentication';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import type { PrismaService } from '../prisma/prisma.service.js';
import { PrismaSessionStore } from './prisma-session.store.js';

interface StoredSessionRow {
  id: string;
  userId: string;
  createdAt: Date;
  expiresAt: Date;
  lastActiveAt: Date;
  mfa: string | null;
  metadata: unknown;
}

type Predicate = (row: StoredSessionRow) => boolean;

function createFakeSessionPrisma(): PrismaService {
  const rows = new Map<string, StoredSessionRow>();

  function cloneRow(row: StoredSessionRow): StoredSessionRow {
    return {
      ...row,
      createdAt: new Date(row.createdAt.getTime()),
      expiresAt: new Date(row.expiresAt.getTime()),
      lastActiveAt: new Date(row.lastActiveAt.getTime()),
      metadata:
        row.metadata === null
          ? null
          : structuredClone(row.metadata),
    };
  }

  function toPredicate(
    filter:
      | Partial<Pick<StoredSessionRow, 'id' | 'userId'>>
      | ((s: Record<string, Record<string, (val: unknown) => Predicate>>) => Predicate),
  ): Predicate {
    if (typeof filter === 'function') {
      return filter({
        id: {
          eq: (val) => (row) => row.id === val,
        },
        expiresAt: {
          lte: (val) => (row) =>
            val instanceof Date && row.expiresAt.getTime() <= val.getTime(),
        },
        lastActiveAt: {
          lt: (val) => (row) =>
            val instanceof Date && row.lastActiveAt.getTime() < val.getTime(),
        },
      });
    }

    return (row) =>
      Object.entries(filter).every(
        ([key, value]) => row[key as keyof StoredSessionRow] === value,
      );
  }

  function makeChain(predicates: Predicate[]) {
    const matching = () =>
      Array.from(rows.values()).filter((row) =>
        predicates.every((predicate) => predicate(row)),
      );

    return {
      where(
        filter:
          | Partial<Pick<StoredSessionRow, 'id' | 'userId'>>
          | ((s: Record<string, Record<string, (val: unknown) => Predicate>>) => Predicate),
      ) {
        return makeChain([...predicates, toPredicate(filter)]);
      },
      first(): Promise<StoredSessionRow | null> {
        const hit = matching()[0];
        return Promise.resolve(hit ? cloneRow(hit) : null);
      },
      all() {
        return {
          toArray(): Promise<StoredSessionRow[]> {
            return Promise.resolve(matching().map(cloneRow));
          },
        };
      },
      updateAll(data: { lastActiveAt: Date }): Promise<void> {
        for (const row of matching()) {
          rows.set(row.id, {
            ...row,
            lastActiveAt: new Date(data.lastActiveAt.getTime()),
          });
        }
        return Promise.resolve();
      },
      delete(): Promise<StoredSessionRow | null> {
        const hit = matching()[0];
        if (!hit) return Promise.resolve(null);
        rows.delete(hit.id);
        return Promise.resolve(cloneRow(hit));
      },
      deleteAll(): Promise<void> {
        for (const row of matching()) {
          rows.delete(row.id);
        }
        return Promise.resolve();
      },
    };
  }

  return {
    orm: {
      public: {
        Session: {
          select: () => makeChain([]),
          where: (
            filter:
              | Partial<Pick<StoredSessionRow, 'id' | 'userId'>>
              | ((s: Record<string, Record<string, (val: unknown) => Predicate>>) => Predicate),
          ) => makeChain([toPredicate(filter)]),
          create(data: StoredSessionRow): Promise<StoredSessionRow> {
            const copy = cloneRow(data);
            rows.set(copy.id, copy);
            return Promise.resolve(cloneRow(copy));
          },
        },
      },
    },
  } as unknown as PrismaService;
}

describe('PrismaSessionStore', () => {
  it('registers itself as the sessions source in AuthenticationStorage', () => {
    const registerSource = vi.fn();
    const storage = { registerSource } as unknown as AuthenticationStorage;
    const store = new PrismaSessionStore(createFakeSessionPrisma(), storage);

    expect(registerSource).toHaveBeenCalledOnce();
    expect(registerSource).toHaveBeenCalledWith({ sessions: store });
  });

  const contractCases = authenticationStoreContract(
    () => {
      const storage = new AuthenticationStorage();
      const store = new PrismaSessionStore(createFakeSessionPrisma(), storage);
      return { sessions: store };
    },
    { contracts: ['sessions'], concurrent: true },
  );

  for (const testCase of contractCases) {
    it(testCase.name, () => testCase.run());
  }
});
