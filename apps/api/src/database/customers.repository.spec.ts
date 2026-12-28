import { CustomersRepository } from './customers.repository';
import { customers, type CustomerRow, type NewCustomerRow } from './schema';
import {
  compileSqlCondition,
  createInsertTx,
  createRepositoryHarness,
  createSelectTx,
  createUpdateTx,
  mockWithTenant,
  TEST_IDS,
} from './test-helpers/repository-test.helpers';

describe('CustomersRepository', () => {
  const tenantId = TEST_IDS.tenant;
  const customerRow: CustomerRow = {
    id: TEST_IDS.row,
    tenantId,
    fullName: 'Lerato Mokoena',
    createdAt: new Date('2026-12-28T00:00:00.000Z'),
  };

  let harness: ReturnType<typeof createRepositoryHarness<CustomersRepository>>;

  beforeEach(() => {
    harness = createRepositoryHarness((db) => new CustomersRepository(db));
  });

  afterEach(async () => {
    await harness.cleanup();
  });

  describe('findById', () => {
    it('scopes the query with withTenant and filters by tenantId and id', async () => {
      const fake = createSelectTx([customerRow]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.findById(tenantId, customerRow.id);

      expect(result).toEqual(customerRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.from).toHaveBeenCalledWith(customers);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"id"');
      expect(query.params).toEqual([tenantId, customerRow.id]);
    });

    it('returns undefined when no customer matches', async () => {
      const fake = createSelectTx([]);
      mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.findById(tenantId, customerRow.id);

      expect(result).toBeUndefined();
    });
  });

  describe('listByTenant', () => {
    it('returns all customer rows for the tenant inside withTenant', async () => {
      const fake = createSelectTx([customerRow]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.listByTenant(tenantId);

      expect(result).toEqual([customerRow]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.from).toHaveBeenCalledWith(customers);
      expect(fake.limit).not.toHaveBeenCalled();

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.params).toEqual([tenantId]);
    });
  });

  describe('create', () => {
    const input: NewCustomerRow = {
      tenantId,
      fullName: 'Lerato Mokoena',
    };

    it('inserts inside withTenant and returns the created row', async () => {
      const fake = createInsertTx([customerRow]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.create(input);

      expect(result).toEqual(customerRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.insert).toHaveBeenCalledWith(customers);
      expect(fake.values).toHaveBeenCalledWith(input);
      expect(fake.returning).toHaveBeenCalledTimes(1);
    });

    it('throws if insert returns no row', async () => {
      const fake = createInsertTx([]);
      mockWithTenant(harness.database, tenantId, fake.tx);

      await expect(harness.repository.create(input)).rejects.toThrow(
        'Failed to create customer row',
      );
    });
  });

  describe('updateFullName', () => {
    it('updates fullName to null inside withTenant for erasure requests', async () => {
      const erasedRow: CustomerRow = { ...customerRow, fullName: null };
      const fake = createUpdateTx([erasedRow]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.updateFullName(
        tenantId,
        customerRow.id,
        null,
      );

      expect(result).toEqual(erasedRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.update).toHaveBeenCalledWith(customers);
      expect(fake.set).toHaveBeenCalledWith({ fullName: null });
      expect(fake.returning).toHaveBeenCalledTimes(1);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"id"');
      expect(query.params).toEqual([tenantId, customerRow.id]);
    });

    it('returns undefined when no customer matches', async () => {
      const fake = createUpdateTx([]);
      mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.updateFullName(
        tenantId,
        customerRow.id,
        'New Name',
      );

      expect(result).toBeUndefined();
    });
  });
});
