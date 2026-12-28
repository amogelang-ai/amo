import { AvailabilityRulesRepository } from './availability-rules.repository';
import {
  availabilityRules,
  type AvailabilityRuleRow,
  type NewAvailabilityRuleRow,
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

describe('AvailabilityRulesRepository', () => {
  const tenantId = TEST_IDS.tenant;
  const row: AvailabilityRuleRow = {
    id: TEST_IDS.row,
    tenantId,
    dayOfWeek: 1,
    startMinutes: 540,
    endMinutes: 1020,
    timezone: 'Africa/Johannesburg',
    isEnabled: true,
    createdAt: new Date('2026-12-28T05:00:00.000Z'),
    updatedAt: new Date('2026-12-28T05:00:00.000Z'),
  };

  let harness: ReturnType<typeof createRepositoryHarness<AvailabilityRulesRepository>>;

  beforeEach(() => {
    harness = createRepositoryHarness((db) => new AvailabilityRulesRepository(db));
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

  describe('listByTenant', () => {
    it('lists tenant rules ordered by dayOfWeek and startMinutes inside withTenant', async () => {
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

  describe('listEnabledByDay', () => {
    it('filters by tenantId, dayOfWeek, and isEnabled = true inside withTenant', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.listEnabledByDay(tenantId, 1);

      expect(result).toEqual([row]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.orderBy).toHaveBeenCalledTimes(1);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"day_of_week"');
      expect(query.sql).toContain('"is_enabled"');
      expect(query.params).toEqual([tenantId, 1, true]);
    });
  });

  describe('create', () => {
    const input: NewAvailabilityRuleRow = {
      tenantId,
      dayOfWeek: 1,
      startMinutes: 540,
      endMinutes: 1020,
    };

    it('inserts inside withTenant and returns created row', async () => {
      const fake = createInsertTx([row]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.create(input);

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.insert).toHaveBeenCalledWith(availabilityRules);
      expect(fake.values).toHaveBeenCalledWith(input);
      expect(fake.returning).toHaveBeenCalledTimes(1);
    });

    it('throws if insert returns no row', async () => {
      const fake = createInsertTx([]);
      mockWithTenant(harness.database, tenantId, fake.tx);

      await expect(harness.repository.create(input)).rejects.toThrow(
        'Failed to create availability rule row',
      );
    });
  });

  describe('update', () => {
    it('updates fields and refreshes updatedAt inside withTenant', async () => {
      const updated = { ...row, endMinutes: 1080 };
      const fake = createUpdateTx([updated]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.update(tenantId, row.id, {
        endMinutes: 1080,
      });

      expect(result).toEqual(updated);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.set).toHaveBeenCalledWith(
        expect.objectContaining({
          endMinutes: 1080,
          updatedAt: expect.any(Date),
        }),
      );
    });
  });

  describe('setEnabled', () => {
    it('toggles isEnabled and refreshes updatedAt inside withTenant', async () => {
      const updated = { ...row, isEnabled: false };
      const fake = createUpdateTx([updated]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.setEnabled(tenantId, row.id, false);

      expect(result).toEqual(updated);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.set).toHaveBeenCalledWith(
        expect.objectContaining({
          isEnabled: false,
          updatedAt: expect.any(Date),
        }),
      );
    });
  });
});
