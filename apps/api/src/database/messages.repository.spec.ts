import { MessagesRepository } from './messages.repository';
import { messages, type MessageRow, type NewMessageRow } from './schema';
import {
  compileSqlCondition,
  createDeleteTx,
  createInsertTx,
  createRepositoryHarness,
  createSelectTx,
  mockWithTenant,
  TEST_IDS,
} from './test-helpers/repository-test.helpers';

describe('MessagesRepository', () => {
  const tenantId = TEST_IDS.tenant;
  const conversationId = TEST_IDS.customer;
  const customerIdentityId = TEST_IDS.connection;
  const row: MessageRow = {
    id: TEST_IDS.row,
    tenantId,
    conversationId,
    customerIdentityId,
    direction: 'inbound',
    senderType: 'customer',
    content: 'Hi, do you have slots tomorrow morning?',
    externalMessageId: 'wamid.HBgLMjcxMjM0NTY3OBIA',
    metadata: {},
    createdAt: new Date('2026-12-28T03:00:00.000Z'),
  };

  let harness: ReturnType<typeof createRepositoryHarness<MessagesRepository>>;

  beforeEach(() => {
    harness = createRepositoryHarness((db) => new MessagesRepository(db));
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

  describe('findByExternalId', () => {
    it('filters by tenantId and externalMessageId inside withTenant', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.findByExternalId(
        tenantId,
        row.externalMessageId!,
      );

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"external_message_id"');
      expect(query.params).toEqual([tenantId, row.externalMessageId]);
    });
  });

  describe('listByConversation', () => {
    it('orders by createdAt ascending inside withTenant', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.listByConversation(
        tenantId,
        conversationId,
      );

      expect(result).toEqual([row]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.orderBy).toHaveBeenCalledTimes(1);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"conversation_id"');
      expect(query.params).toEqual([tenantId, conversationId]);
    });
  });

  describe('create', () => {
    const input: NewMessageRow = {
      tenantId,
      conversationId,
      customerIdentityId,
      direction: 'inbound',
      senderType: 'customer',
      content: 'Hi, do you have slots tomorrow morning?',
      externalMessageId: 'wamid.HBgLMjcxMjM0NTY3OBIA',
    };

    it('inserts inside withTenant and returns the created row', async () => {
      const fake = createInsertTx([row]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.create(input);

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.insert).toHaveBeenCalledWith(messages);
      expect(fake.values).toHaveBeenCalledWith(input);
      expect(fake.returning).toHaveBeenCalledTimes(1);
    });

    it('throws if insert returns no row', async () => {
      const fake = createInsertTx([]);
      mockWithTenant(harness.database, tenantId, fake.tx);

      await expect(harness.repository.create(input)).rejects.toThrow(
        'Failed to create message row',
      );
    });
  });

  describe('deleteByConversationId', () => {
    it('deletes matching messages inside withTenant and returns count', async () => {
      const fake = createDeleteTx([{ id: row.id }]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const count = await harness.repository.deleteByConversationId(
        tenantId,
        conversationId,
      );

      expect(count).toBe(1);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.delete).toHaveBeenCalledWith(messages);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"conversation_id"');
      expect(query.params).toEqual([tenantId, conversationId]);
    });
  });
});
