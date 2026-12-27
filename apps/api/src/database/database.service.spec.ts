import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema';
import { DatabaseService } from './database.service';

describe('DatabaseService', () => {
  const validConfig = new ConfigService<Env, true>({
    NODE_ENV: 'test',
    PORT: 3000,
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/amogelang',
    REDIS_URL: 'redis://localhost:6379',
  });

  let service: DatabaseService;

  beforeEach(() => {
    service = new DatabaseService(validConfig);
  });

  afterEach(async () => {
    await service.onModuleDestroy();
  });

  it('rejects non-UUID tenant IDs before opening a transaction', async () => {
    const txSpy = jest.spyOn(service.db, 'transaction');

    await expect(service.withTenant('not-a-uuid', async () => 'ok')).rejects.toThrow(
      /Invalid tenantId/,
    );
    expect(txSpy).not.toHaveBeenCalled();
  });

  it('executes set_config transaction-locally before running the callback', async () => {
    const tenantId = '11111111-2222-4333-8444-555555555555';
    const executedQueries: unknown[] = [];

    const fakeTx = {
      execute: jest.fn(async (query: unknown) => {
        executedQueries.push(query);
        return { rows: [] };
      }),
    };

    jest
      .spyOn(service.db, 'transaction')
      .mockImplementation(async (callback: (tx: never) => Promise<unknown>) =>
        callback(fakeTx as never),
      );

    const result = await service.withTenant(tenantId, async (tx) => {
      expect(tx).toBe(fakeTx);
      return 'tenant-result';
    });

    expect(result).toBe('tenant-result');
    expect(fakeTx.execute).toHaveBeenCalledTimes(1);
    expect(executedQueries[0]).toBeDefined();
  });
});
