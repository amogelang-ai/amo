import { KnowledgeChunksRepository } from './knowledge-chunks.repository';
import {
  EMBEDDING_DIMENSIONS,
  knowledgeChunks,
  type KnowledgeChunkRow,
  type NewKnowledgeChunkRow,
} from './schema';
import {
  compileSqlCondition,
  createDeleteTx,
  createInsertTx,
  createRepositoryHarness,
  createSelectTx,
  mockWithTenant,
  TEST_IDS,
} from './test-helpers/repository-test.helpers';

describe('KnowledgeChunksRepository', () => {
  const tenantId = TEST_IDS.tenant;
  const sampleEmbedding = Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0.01);
  const row: KnowledgeChunkRow = {
    id: TEST_IDS.row,
    tenantId,
    documentKey: 'cancellation-policy.md',
    sourceTitle: 'Cancellation Policy',
    chunkIndex: 0,
    content: 'Cancellations require at least 24 hours notice.',
    metadata: { section: 'refunds' },
    embedding: sampleEmbedding,
    createdAt: new Date('2026-12-28T04:00:00.000Z'),
  };

  let harness: ReturnType<typeof createRepositoryHarness<KnowledgeChunksRepository>>;

  beforeEach(() => {
    harness = createRepositoryHarness((db) => new KnowledgeChunksRepository(db));
  });

  afterEach(async () => {
    await harness.cleanup();
  });

  describe('findById', () => {
    it('scopes with withTenant and filters by tenantId and id', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.findById(tenantId, row.id);

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"id"');
      expect(query.params).toEqual([tenantId, row.id]);
    });
  });

  describe('listByDocument', () => {
    it('orders by chunkIndex ascending inside withTenant', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.listByDocument(tenantId, row.documentKey);

      expect(result).toEqual([row]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.orderBy).toHaveBeenCalledTimes(1);

      const query = compileSqlCondition(fake.capturedConditions[0]);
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
      const withTenantSpy = jest.spyOn(harness.database, 'withTenant');

      const result = await harness.repository.createMany(tenantId, []);

      expect(result).toEqual([]);
      expect(withTenantSpy).not.toHaveBeenCalled();
    });

    it('inserts batch inside withTenant and returns created rows', async () => {
      const fake = createInsertTx([row]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.createMany(tenantId, [input]);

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
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.searchSimilar(
        tenantId,
        sampleEmbedding,
        3,
      );

      expect(result).toEqual([searchResult]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.orderBy).toHaveBeenCalledTimes(1);
      expect(fake.limit).toHaveBeenCalledWith(3);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.params).toEqual([tenantId]);
    });
  });

  describe('deleteByDocument', () => {
    it('deletes chunks for a document inside withTenant and returns count', async () => {
      const fake = createDeleteTx([{ id: row.id }]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const count = await harness.repository.deleteByDocument(tenantId, row.documentKey);

      expect(count).toBe(1);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.delete).toHaveBeenCalledWith(knowledgeChunks);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"document_key"');
      expect(query.params).toEqual([tenantId, row.documentKey]);
    });
  });
});
