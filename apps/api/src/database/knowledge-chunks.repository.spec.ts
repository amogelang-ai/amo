import { ConfigService } from '@nestjs/config';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Env } from '../config/env.schema';
import { DatabaseService } from './database.service';
import { KnowledgeChunksRepository } from './knowledge-chunks.repository';
import {
  EMBEDDING_DIMENSIONS,
  knowledgeChunks,
  type KnowledgeChunkRow,
  type NewKnowledgeChunkRow,
} from './schema';

const pgDialect = new PgDialect();

function createSelectTx(rows: unknown[]) {
  const capturedConditions: (SQL | undefined)[] = [];
  const limit = jest.fn(async () => rows);
  const orderBy = jest.fn(() => Object.assign(Promise.resolve(rows), { limit }));
  const where = jest.fn((condition: SQL | undefined) => {
    capturedConditions.push(condition);
    return Object.assign(Promise.resolve(rows), { limit, orderBy });
  });
  const from = jest.fn(() => ({ where }));
  const select = jest.fn(() => ({ from }));

  return { tx: { select }, select, from, limit, orderBy, capturedConditions };
}

function createInsertTx(rows: KnowledgeChunkRow[]) {
  const returning = jest.fn(async () => rows);
  const values = jest.fn(() => ({ returning }));
  const insert = jest.fn(() => ({ values }));

  return { tx: { insert }, insert, values, returning };
}

function createDeleteTx(rows: { id: string }[]) {
  const capturedConditions: (SQL | undefined)[] = [];
  const returning = jest.fn(async () => rows);
  const where = jest.fn((condition: SQL | undefined) => {
    capturedConditions.push(condition);
    return { returning };
  });
  const del = jest.fn(() => ({ where }));

  return { tx: { delete: del }, delete: del, where, returning, capturedConditions };
}

function getRequiredCondition(condition: SQL | undefined): SQL {
  if (!condition) {
    throw new Error('Expected WHERE condition to be passed');
  }
  return condition;
}

function mockWithTenant(database: DatabaseService, expectedTenantId: string, tx: unknown) {
  return jest.spyOn(database, 'withTenant').mockImplementation((scopedTenantId, fn) => {
    expect(scopedTenantId).toBe(expectedTenantId);
    return fn(tx as never);
  });
}

describe('KnowledgeChunksRepository', () => {
  const validConfig = new ConfigService<Env, true>({
    NODE_ENV: 'test',
    PORT: 3000,
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/amogelang',
    REDIS_URL: 'redis://localhost:6379',
  });

  const tenantId = '11111111-2222-4333-8444-555555555555';
  const sampleEmbedding = Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0.01);
  const row: KnowledgeChunkRow = {
    id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    tenantId,
    documentKey: 'cancellation-policy.md',
    sourceTitle: 'Cancellation Policy',
    chunkIndex: 0,
    content: 'Cancellations require at least 24 hours notice.',
    metadata: { section: 'refunds' },
    embedding: sampleEmbedding,
    createdAt: new Date('2026-12-28T04:00:00.000Z'),
  };

  let database: DatabaseService;
  let repository: KnowledgeChunksRepository;

  beforeEach(() => {
    database = new DatabaseService(validConfig);
    repository = new KnowledgeChunksRepository(database);
  });

  afterEach(async () => {
    await database.onModuleDestroy();
  });

  describe('findById', () => {
    it('scopes with withTenant and filters by tenantId and id', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.findById(tenantId, row.id);

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"id"');
      expect(query.params).toEqual([tenantId, row.id]);
    });
  });

  describe('listByDocument', () => {
    it('orders by chunkIndex ascending inside withTenant', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.listByDocument(tenantId, row.documentKey);

      expect(result).toEqual([row]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.orderBy).toHaveBeenCalledTimes(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"document_key"');
      expect(query.params).toEqual([tenantId, row.documentKey]);
    });
  });

  describe('createMany', () => {
    const input: NewKnowledgeChunkRow = {
      tenantId,
      documentKey: row.documentKey,
      sourceTitle: row.sourceTitle,
      chunkIndex: 0,
      content: row.content,
      embedding: sampleEmbedding,
    };

    it('returns empty array without opening a tenant transaction when given no rows', async () => {
      const withTenantSpy = jest.spyOn(database, 'withTenant');

      const result = await repository.createMany(tenantId, []);

      expect(result).toEqual([]);
      expect(withTenantSpy).not.toHaveBeenCalled();
    });

    it('inserts batch inside withTenant and returns created rows', async () => {
      const fake = createInsertTx([row]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.createMany(tenantId, [input]);

      expect(result).toEqual([row]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.insert).toHaveBeenCalledWith(knowledgeChunks);
      expect(fake.values).toHaveBeenCalledWith([input]);
      expect(fake.returning).toHaveBeenCalledTimes(1);
    });
  });

  describe('searchSimilar', () => {
    it('queries inside withTenant with tenantId filter and limit', async () => {
      const searchResult = { ...row, similarity: 0.94 };
      const fake = createSelectTx([searchResult]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.searchSimilar(tenantId, sampleEmbedding, 3);

      expect(result).toEqual([searchResult]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.orderBy).toHaveBeenCalledTimes(1);
      expect(fake.limit).toHaveBeenCalledWith(3);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.params).toEqual([tenantId]);
    });
  });

  describe('deleteByDocument', () => {
    it('deletes chunks for a document inside withTenant and returns count', async () => {
      const fake = createDeleteTx([{ id: row.id }]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const count = await repository.deleteByDocument(tenantId, row.documentKey);

      expect(count).toBe(1);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.delete).toHaveBeenCalledWith(knowledgeChunks);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"document_key"');
      expect(query.params).toEqual([tenantId, row.documentKey]);
    });
  });
});
