import {
  tenantChannels,
  type NewTenantChannelRow,
  type TenantChannelRow,
} from './schema';
import { TenantChannelsRepository } from './tenant-channels.repository';
import {
  compileSqlCondition,
  createInsertTx,
  createRepositoryHarness,
  createSelectTx,
  mockWithTenant,
  TEST_IDS,
} from './test-helpers/repository-test.helpers';

describe('TenantChannelsRepository', () => {
  const tenantId = TEST_IDS.tenant;
  const channelRow: TenantChannelRow = {
    id: TEST_IDS.row,
    tenantId,
    channelType: 'whatsapp',
    externalId: '123456789012345',
    credentialsEncrypted: 'enc:v1:iv:tag:ciphertext',
    isActive: true,
    createdAt: new Date('2026-12-27T10:00:00.000Z'),
  };

  let harness: ReturnType<typeof createRepositoryHarness<TenantChannelsRepository>>;

  beforeEach(() => {
    harness = createRepositoryHarness((db) => new TenantChannelsRepository(db));
  });

  afterEach(async () => {
    await harness.cleanup();
  });

  describe('findById', () => {
    it('scopes the query with withTenant and filters by tenantId and id', async () => {
      const fake = createSelectTx([channelRow]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.findById(tenantId, channelRow.id);

      expect(result).toEqual(channelRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.from).toHaveBeenCalledWith(tenantChannels);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"id"');
      expect(query.params).toEqual([tenantId, channelRow.id]);
    });

    it('returns undefined when no channel matches', async () => {
      const fake = createSelectTx([]);
      mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.findById(tenantId, channelRow.id);

      expect(result).toBeUndefined();
    });
  });

  describe('findByTypeAndExternalId', () => {
    it('scopes the query and matches channelType and externalId verbatim', async () => {
      const externalId = '  WidgetKey_AbC123  ';
      const webChannelRow: TenantChannelRow = {
        ...channelRow,
        channelType: 'web',
        externalId,
      };
      const fake = createSelectTx([webChannelRow]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.findByTypeAndExternalId(
        tenantId,
        'web',
        externalId,
      );

      expect(result).toEqual(webChannelRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.from).toHaveBeenCalledWith(tenantChannels);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"channel_type"');
      expect(query.sql).toContain('"external_id"');
      expect(query.params).toEqual([tenantId, 'web', externalId]);
    });

    it('returns undefined when no channel matches', async () => {
      const fake = createSelectTx([]);
      mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.findByTypeAndExternalId(
        tenantId,
        'whatsapp',
        'missing',
      );

      expect(result).toBeUndefined();
    });
  });

  describe('listByTenant', () => {
    it('returns all channel rows for the tenant inside withTenant', async () => {
      const fake = createSelectTx([channelRow]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.listByTenant(tenantId);

      expect(result).toEqual([channelRow]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.from).toHaveBeenCalledWith(tenantChannels);
      expect(fake.limit).not.toHaveBeenCalled();

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.params).toEqual([tenantId]);
    });
  });

  describe('create', () => {
    const input: NewTenantChannelRow = {
      tenantId,
      channelType: 'web',
      externalId: '  WidgetKey_AbC123  ',
      credentialsEncrypted: 'enc:v1:iv:tag:ciphertext',
    };

    it('inserts input verbatim inside withTenant and returns the created row', async () => {
      const createdRow: TenantChannelRow = {
        ...channelRow,
        channelType: 'web',
        externalId: input.externalId,
      };
      const fake = createInsertTx([createdRow]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.create(input);

      expect(result).toEqual(createdRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.insert).toHaveBeenCalledWith(tenantChannels);
      expect(fake.values).toHaveBeenCalledWith(input);
      expect(fake.returning).toHaveBeenCalledTimes(1);
    });

    it('throws if insert returns no row', async () => {
      const fake = createInsertTx([]);
      mockWithTenant(harness.database, tenantId, fake.tx);

      await expect(harness.repository.create(input)).rejects.toThrow(
        'Failed to create tenant channel row',
      );
    });
  });
});
