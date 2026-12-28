import { CustomerIdentitiesRepository } from './customer-identities.repository';
import {
  customerIdentities,
  type CustomerIdentityRow,
  type NewCustomerIdentityRow,
} from './schema';
import {
  compileSqlCondition,
  createDeleteTx,
  createInsertTx,
  createRepositoryHarness,
  createSelectTx,
  createUpdateTx,
  mockWithTenant,
  TEST_IDS,
} from './test-helpers/repository-test.helpers';

describe('CustomerIdentitiesRepository', () => {
  const tenantId = TEST_IDS.tenant;
  const customerId = TEST_IDS.customer;
  const identityRow: CustomerIdentityRow = {
    id: TEST_IDS.row,
    tenantId,
    customerId,
    channelType: 'whatsapp',
    externalIdentifier: '+27821234567',
    optedOutAt: null,
    createdAt: new Date('2026-12-28T01:00:00.000Z'),
  };

  let harness: ReturnType<
    typeof createRepositoryHarness<CustomerIdentitiesRepository>
  >;

  beforeEach(() => {
    harness = createRepositoryHarness(
      (db) => new CustomerIdentitiesRepository(db),
    );
  });

  afterEach(async () => {
    await harness.cleanup();
  });

  describe('findById', () => {
    it('scopes with withTenant and filters by tenantId and id', async () => {
      const fake = createSelectTx([identityRow]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.findById(tenantId, identityRow.id);

      expect(result).toEqual(identityRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.from).toHaveBeenCalledWith(customerIdentities);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"id"');
      expect(query.params).toEqual([tenantId, identityRow.id]);
    });
  });

  describe('findByChannelIdentifier', () => {
    it('preserves externalIdentifier verbatim and filters by tenantId, channelType, and identifier', async () => {
      const externalIdentifier = '  +27821234567  ';
      const row = { ...identityRow, externalIdentifier };
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.findByChannelIdentifier(
        tenantId,
        'whatsapp',
        externalIdentifier,
      );

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"channel_type"');
      expect(query.sql).toContain('"external_identifier"');
      expect(query.params).toEqual([tenantId, 'whatsapp', externalIdentifier]);
    });
  });

  describe('listByCustomer', () => {
    it('returns all identities for the customer without limit(1)', async () => {
      const fake = createSelectTx([identityRow]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.listByCustomer(tenantId, customerId);

      expect(result).toEqual([identityRow]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.limit).not.toHaveBeenCalled();

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"customer_id"');
      expect(query.params).toEqual([tenantId, customerId]);
    });
  });

  describe('create', () => {
    const input: NewCustomerIdentityRow = {
      tenantId,
      customerId,
      channelType: 'whatsapp',
      externalIdentifier: '+27821234567',
    };

    it('inserts inside withTenant and returns the created row', async () => {
      const fake = createInsertTx([identityRow]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.create(input);

      expect(result).toEqual(identityRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.insert).toHaveBeenCalledWith(customerIdentities);
      expect(fake.values).toHaveBeenCalledWith(input);
      expect(fake.returning).toHaveBeenCalledTimes(1);
    });

    it('throws if insert returns no row', async () => {
      const fake = createInsertTx([]);
      mockWithTenant(harness.database, tenantId, fake.tx);

      await expect(harness.repository.create(input)).rejects.toThrow(
        'Failed to create customer identity row',
      );
    });
  });

  describe('setOptedOutAt', () => {
    it('updates optedOutAt inside withTenant', async () => {
      const optedOutAt = new Date('2026-12-28T02:00:00.000Z');
      const updatedRow = { ...identityRow, optedOutAt };
      const fake = createUpdateTx([updatedRow]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.setOptedOutAt(
        tenantId,
        identityRow.id,
        optedOutAt,
      );

      expect(result).toEqual(updatedRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.set).toHaveBeenCalledWith({ optedOutAt });

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"id"');
      expect(query.params).toEqual([tenantId, identityRow.id]);
    });
  });

  describe('deleteByCustomerId', () => {
    it('deletes matching identities inside withTenant and returns count', async () => {
      const fake = createDeleteTx([{ id: identityRow.id }]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const count = await harness.repository.deleteByCustomerId(tenantId, customerId);

      expect(count).toBe(1);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.delete).toHaveBeenCalledWith(customerIdentities);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"customer_id"');
      expect(query.params).toEqual([tenantId, customerId]);
    });
  });
});
