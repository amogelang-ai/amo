import { PreTenantLookupRepository } from './pre-tenant-lookup.repository';
import {
  createRepositoryHarness,
  TEST_IDS,
} from './test-helpers/repository-test.helpers';

describe('PreTenantLookupRepository', () => {
  let harness: ReturnType<typeof createRepositoryHarness<PreTenantLookupRepository>>;

  beforeEach(() => {
    harness = createRepositoryHarness((db) => new PreTenantLookupRepository(db));
  });

  afterEach(async () => {
    await harness.cleanup();
  });

  describe('resolveChannelTenant', () => {
    it('maps snake_case RPC output to camelCase without calling withTenant', async () => {
      const withTenantSpy = jest.spyOn(harness.database, 'withTenant');
      const executeSpy = jest
        .spyOn(harness.database.db, 'execute')
        .mockResolvedValue({
          rows: [
            {
              tenant_id: TEST_IDS.tenant,
              credentials_encrypted: 'enc:v1:payload',
            },
          ],
        } as never);

      const res = await harness.repository.resolveChannelTenant('whatsapp', '12345');

      expect(withTenantSpy).not.toHaveBeenCalled();
      expect(executeSpy).toHaveBeenCalledTimes(1);
      expect(res).toEqual({
        tenantId: TEST_IDS.tenant,
        credentialsEncrypted: 'enc:v1:payload',
      });
    });

    it('returns undefined when no active channel matches', async () => {
      jest.spyOn(harness.database.db, 'execute').mockResolvedValue({ rows: [] } as never);

      const res = await harness.repository.resolveChannelTenant('web', 'missing');

      expect(res).toBeUndefined();
    });
  });

  describe('resolveCalendarWatchTenant', () => {
    it('maps calendar watch lookup output without calling withTenant', async () => {
      const withTenantSpy = jest.spyOn(harness.database, 'withTenant');
      jest.spyOn(harness.database.db, 'execute').mockResolvedValue({
        rows: [
          {
            tenant_id: TEST_IDS.tenant,
            calendar_connection_id: TEST_IDS.connection,
          },
        ],
      } as never);

      const res = await harness.repository.resolveCalendarWatchTenant('chan-1');

      expect(withTenantSpy).not.toHaveBeenCalled();
      expect(res).toEqual({
        tenantId: TEST_IDS.tenant,
        calendarConnectionId: TEST_IDS.connection,
      });
    });

    it('returns undefined when no active watch channel matches', async () => {
      jest.spyOn(harness.database.db, 'execute').mockResolvedValue({ rows: [] } as never);

      const res = await harness.repository.resolveCalendarWatchTenant('missing');

      expect(res).toBeUndefined();
    });
  });
});
