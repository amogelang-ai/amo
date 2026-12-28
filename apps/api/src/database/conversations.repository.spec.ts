import { ConversationsRepository } from './conversations.repository';
import {
  conversations,
  type ConversationRow,
  type NewConversationRow,
} from './schema';
import {
  compileSqlCondition,
  createInsertTx,
  createRepositoryHarness,
  createSelectTx,
  createUpdateTx,
  mockWithTenant,
  TEST_IDS,
} from './test-helpers/repository-test.helpers';

describe('ConversationsRepository', () => {
  const tenantId = TEST_IDS.tenant;
  const customerId = TEST_IDS.customer;
  const customerIdentityId = TEST_IDS.connection;
  const row: ConversationRow = {
    id: TEST_IDS.row,
    tenantId,
    customerId,
    customerIdentityId,
    channelType: 'whatsapp',
    status: 'ai_active',
    metadata: {},
    lastCustomerMessageAt: new Date('2026-12-28T02:00:00.000Z'),
    lastMessageAt: new Date('2026-12-28T02:00:05.000Z'),
    createdAt: new Date('2026-12-28T01:59:00.000Z'),
  };

  let harness: ReturnType<typeof createRepositoryHarness<ConversationsRepository>>;

  beforeEach(() => {
    harness = createRepositoryHarness((db) => new ConversationsRepository(db));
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

  describe('findOpenByIdentity', () => {
    it('filters by tenantId, customerIdentityId, and non-closed status', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.findOpenByIdentity(
        tenantId,
        customerIdentityId,
      );

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"customer_identity_id"');
      expect(query.sql).toContain('"status"');
      expect(query.params).toEqual([tenantId, customerIdentityId, 'closed']);
    });
  });

  describe('listByTenant', () => {
    it('orders by lastMessageAt descending inside withTenant', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.listByTenant(tenantId);

      expect(result).toEqual([row]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.orderBy).toHaveBeenCalledTimes(1);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.params).toEqual([tenantId]);
    });
  });

  describe('create', () => {
    const input: NewConversationRow = {
      tenantId,
      customerId,
      customerIdentityId,
      channelType: 'whatsapp',
    };

    it('inserts inside withTenant and returns the created row', async () => {
      const fake = createInsertTx([row]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.create(input);

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.insert).toHaveBeenCalledWith(conversations);
      expect(fake.values).toHaveBeenCalledWith(input);
      expect(fake.returning).toHaveBeenCalledTimes(1);
    });

    it('throws if insert returns no row', async () => {
      const fake = createInsertTx([]);
      mockWithTenant(harness.database, tenantId, fake.tx);

      await expect(harness.repository.create(input)).rejects.toThrow(
        'Failed to create conversation row',
      );
    });
  });

  describe('updateStatus', () => {
    it('updates status inside withTenant', async () => {
      const updated = { ...row, status: 'human_takeover' as const };
      const fake = createUpdateTx([updated]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.updateStatus(
        tenantId,
        row.id,
        'human_takeover',
      );

      expect(result).toEqual(updated);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.set).toHaveBeenCalledWith({ status: 'human_takeover' });
    });
  });

  describe('touchActivity', () => {
    it('updates only provided timestamp fields inside withTenant', async () => {
      const ts = new Date('2026-12-28T03:00:00.000Z');
      const updated = { ...row, lastCustomerMessageAt: ts, lastMessageAt: ts };
      const fake = createUpdateTx([updated]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.touchActivity(tenantId, row.id, {
        lastCustomerMessageAt: ts,
        lastMessageAt: ts,
      });

      expect(result).toEqual(updated);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.set).toHaveBeenCalledWith({
        lastCustomerMessageAt: ts,
        lastMessageAt: ts,
      });
    });
  });
});
