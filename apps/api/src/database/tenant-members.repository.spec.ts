import {
  tenantMembers,
  type NewTenantMemberRow,
  type TenantMemberRow,
} from './schema';
import { TenantMembersRepository } from './tenant-members.repository';
import {
  compileSqlCondition,
  createInsertTx,
  createRepositoryHarness,
  createSelectTx,
  mockWithTenant,
  TEST_IDS,
} from './test-helpers/repository-test.helpers';

describe('TenantMembersRepository', () => {
  const tenantId = TEST_IDS.tenant;
  const memberRow: TenantMemberRow = {
    id: TEST_IDS.row,
    tenantId,
    email: 'lerato@studio.co.za',
    passwordHash: '$argon2id$hashed-value',
    fullName: 'Lerato Mokoena',
    role: 'owner',
    isActive: true,
    createdAt: new Date('2026-12-27T10:00:00.000Z'),
  };

  let harness: ReturnType<typeof createRepositoryHarness<TenantMembersRepository>>;

  beforeEach(() => {
    harness = createRepositoryHarness((db) => new TenantMembersRepository(db));
  });

  afterEach(async () => {
    await harness.cleanup();
  });

  describe('findById', () => {
    it('scopes the query with withTenant and filters by tenantId and id', async () => {
      const fake = createSelectTx([memberRow]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.findById(tenantId, memberRow.id);

      expect(result).toEqual(memberRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.from).toHaveBeenCalledWith(tenantMembers);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"id"');
      expect(query.params).toEqual([tenantId, memberRow.id]);
    });

    it('returns undefined when no member matches', async () => {
      const fake = createSelectTx([]);
      mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.findById(tenantId, memberRow.id);

      expect(result).toBeUndefined();
    });
  });

  describe('findByEmail', () => {
    it('trims and lowercases email before querying inside withTenant', async () => {
      const fake = createSelectTx([memberRow]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.findByEmail(
        tenantId,
        '  Lerato@Studio.CO.ZA  ',
      );

      expect(result).toEqual(memberRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.from).toHaveBeenCalledWith(tenantMembers);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"email"');
      expect(query.params).toEqual([tenantId, 'lerato@studio.co.za']);
    });
  });

  describe('listByTenant', () => {
    it('returns all member rows for the tenant inside withTenant', async () => {
      const fake = createSelectTx([memberRow]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.listByTenant(tenantId);

      expect(result).toEqual([memberRow]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.from).toHaveBeenCalledWith(tenantMembers);
      expect(fake.limit).not.toHaveBeenCalled();

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.params).toEqual([tenantId]);
    });
  });

  describe('create', () => {
    const input: NewTenantMemberRow = {
      tenantId,
      email: '  Lerato@Studio.CO.ZA  ',
      passwordHash: '$argon2id$hashed-value',
      fullName: 'Lerato Mokoena',
      role: 'owner',
    };

    it('normalizes email, inserts inside withTenant, and returns the created row', async () => {
      const fake = createInsertTx([memberRow]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.create(input);

      expect(result).toEqual(memberRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.insert).toHaveBeenCalledWith(tenantMembers);
      expect(fake.values).toHaveBeenCalledWith({
        ...input,
        email: 'lerato@studio.co.za',
      });
      expect(fake.returning).toHaveBeenCalledTimes(1);
    });

    it('throws if insert returns no row', async () => {
      const fake = createInsertTx([]);
      mockWithTenant(harness.database, tenantId, fake.tx);

      await expect(harness.repository.create(input)).rejects.toThrow(
        'Failed to create tenant member row',
      );
    });
  });
});
