import { ConfigService } from '@nestjs/config';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Env } from '../../config/env.schema';
import { DatabaseService } from '../database.service';

const pgDialect = new PgDialect();

export const TEST_IDS = {
  tenant: '11111111-2222-4333-8444-555555555555',
  customer: '22222222-3333-4444-8555-666666666666',
  connection: '33333333-4444-4555-8666-777777777777',
  row: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
  rowAltA: 'bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee',
  rowAltB: 'cccccccc-bbbb-4ccc-8ddd-eeeeeeeeeeee',
} as const;

export function createTestConfigService(): ConfigService<Env, true> {
  return new ConfigService<Env, true>({
    NODE_ENV: 'test',
    PORT: 3000,
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/amogelang',
    REDIS_URL: 'redis://localhost:6379',
  });
}

export function createSelectTx<TRow>(rows: TRow[]) {
  const capturedConditions: (SQL | undefined)[] = [];
  const limit = jest.fn(async () => rows);
  const orderBy = jest.fn(() => Object.assign(Promise.resolve(rows), { limit }));
  const where = jest.fn((condition: SQL | undefined) => {
    capturedConditions.push(condition);
    return Object.assign(Promise.resolve(rows), { limit, orderBy });
  });
  const from = jest.fn(() => ({ where }));
  const select = jest.fn(() => ({ from }));

  return { tx: { select }, from, limit, orderBy, capturedConditions };
}

export function createInsertTx<TRow>(rows: TRow[]) {
  const returning = jest.fn(async () => rows);
  const values = jest.fn(() => ({ returning }));
  const insert = jest.fn(() => ({ values }));

  return { tx: { insert }, insert, values, returning };
}

export function createUpdateTx<TRow>(rows: TRow[]) {
  const capturedConditions: (SQL | undefined)[] = [];
  const returning = jest.fn(async () => rows);
  const where = jest.fn((condition: SQL | undefined) => {
    capturedConditions.push(condition);
    return { returning };
  });
  const set = jest.fn(() => ({ where }));
  const update = jest.fn(() => ({ set }));

  return { tx: { update }, update, set, where, returning, capturedConditions };
}

export function compileSqlCondition(condition: SQL | undefined): {
  sql: string;
  params: unknown[];
} {
  if (!condition) {
    throw new Error('Expected WHERE condition to be passed');
  }
  return pgDialect.sqlToQuery(condition);
}

export function mockWithTenant(
  database: DatabaseService,
  expectedTenantId: string,
  tx: unknown,
) {
  return jest.spyOn(database, 'withTenant').mockImplementation((scopedTenantId, fn) => {
    expect(scopedTenantId).toBe(expectedTenantId);
    return fn(tx as never);
  });
}

export function createRepositoryHarness<TRepo>(
  factory: (database: DatabaseService) => TRepo,
) {
  const database = new DatabaseService(createTestConfigService());
  const repository = factory(database);

  return {
    database,
    repository,
    cleanup: () => database.onModuleDestroy(),
  };
}

export function createDeleteTx<TRow extends { id: string }>(rows: TRow[]) {
  const capturedConditions: (SQL | undefined)[] = [];
  const returning = jest.fn(async () => rows);
  const where = jest.fn((condition: SQL | undefined) => {
    capturedConditions.push(condition);
    return { returning };
  });
  const del = jest.fn(() => ({ where }));

  return { tx: { delete: del }, delete: del, where, returning, capturedConditions };
}
