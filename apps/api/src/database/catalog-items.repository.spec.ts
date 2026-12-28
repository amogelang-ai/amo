import { CatalogItemsRepository } from './catalog-items.repository';
import {
  catalogItems,
  type CatalogItemRow,
  type NewCatalogItemRow,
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

describe('CatalogItemsRepository', () => {
  const tenantId = TEST_IDS.tenant;
  const row: CatalogItemRow = {
    id: TEST_IDS.row,
    tenantId,
    kind: 'service',
    name: 'Haircut & Beard Trim',
    description: '45-minute grooming session',
    durationMinutes: 45,
    priceCents: 25000,
    currency: 'ZAR',
    attributes: { walkInsAllowed: false },
    isActive: true,
    createdAt: new Date('2026-12-28T03:00:00.000Z'),
    updatedAt: new Date('2026-12-28T03:00:00.000Z'),
  };

  let harness: ReturnType<typeof createRepositoryHarness<CatalogItemsRepository>>;

  beforeEach(() => {
    harness = createRepositoryHarness((db) => new CatalogItemsRepository(db));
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

  describe('listActiveByTenant', () => {
    it('filters by tenantId and isActive = true inside withTenant', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.listActiveByTenant(tenantId);

      expect(result).toEqual([row]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.orderBy).toHaveBeenCalledTimes(1);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"is_active"');
      expect(query.params).toEqual([tenantId, true]);
    });
  });

  describe('listByTenant', () => {
    it('lists all tenant items ordered by name inside withTenant', async () => {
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
    const input: NewCatalogItemRow = {
      tenantId,
      kind: 'service',
      name: 'Haircut & Beard Trim',
      durationMinutes: 45,
      priceCents: 25000,
    };

    it('inserts inside withTenant and returns the created row', async () => {
      const fake = createInsertTx([row]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.create(input);

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.insert).toHaveBeenCalledWith(catalogItems);
      expect(fake.values).toHaveBeenCalledWith(input);
      expect(fake.returning).toHaveBeenCalledTimes(1);
    });

    it('throws if insert returns no row', async () => {
      const fake = createInsertTx([]);
      mockWithTenant(harness.database, tenantId, fake.tx);

      await expect(harness.repository.create(input)).rejects.toThrow(
        'Failed to create catalog item row',
      );
    });
  });

  describe('update', () => {
    it('updates fields and refreshes updatedAt inside withTenant', async () => {
      const updated = { ...row, priceCents: 28000 };
      const fake = createUpdateTx([updated]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.update(tenantId, row.id, {
        priceCents: 28000,
      });

      expect(result).toEqual(updated);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.set).toHaveBeenCalledWith(
        expect.objectContaining({
          priceCents: 28000,
          updatedAt: expect.any(Date),
        }),
      );
    });
  });

  describe('setActive', () => {
    it('toggles isActive and refreshes updatedAt inside withTenant', async () => {
      const updated = { ...row, isActive: false };
      const fake = createUpdateTx([updated]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.setActive(tenantId, row.id, false);

      expect(result).toEqual(updated);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.set).toHaveBeenCalledWith(
        expect.objectContaining({
          isActive: false,
          updatedAt: expect.any(Date),
        }),
      );
    });
  });
});
