import { ConfigService } from '@nestjs/config';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Env } from '../config/env.schema';
import { ConversationsRepository } from './conversations.repository';
import { DatabaseService } from './database.service';
import {
  conversations,
  type ConversationRow,
  type NewConversationRow,
} from './schema';

const pgDialect = new PgDialect();

function createSelectTx(rows: ConversationRow[]) {
  const capturedConditions: (SQL | undefined)[] = [];
  const limit = jest.fn(async () => rows);
  const orderBy = jest.fn(async () => rows);
  const where = jest.fn((condition: SQL | undefined) => {
    capturedConditions.push(condition);
    return Object.assign(Promise.resolve(rows), { limit, orderBy });
  });
  const from = jest.fn(() => ({ where }));
  const select = jest.fn(() => ({ from }));

  return { tx: { select }, from, limit, orderBy, capturedConditions };
}

function createInsertTx(rows: ConversationRow[]) {
  const returning = jest.fn(async () => rows);
  const values = jest.fn(() => ({ returning }));
  const insert = jest.fn(() => ({ values }));

  return { tx: { insert }, insert, values, returning };
}

function createUpdateTx(rows: ConversationRow[]) {
  const capturedConditions: (SQL | undefined)[] = [];
  const returning = jest.fn(async () => rows);
  const where = jest.fn((condition: SQL | undefined) => {
    capturedConditions.push(condition);
    return { returning };
  });
  const set = jest.fn(() => ({ where }));
  const update = jest.fn(() => ({ set }));

  return { tx: { update }, update, set, where, returning, capturedConditions };
}

function getRequiredCondition(condition: SQL | undefined): SQL {
  if (!condition) {
    throw new Error('Expected WHERE condition to be passed');
  }
  return condition;
}

function mockWithTenant(database: DatabaseService, expectedTenantId: string, tx: unknown) {
  return jest.spyOn(database, 'withTenant').mockImplementation((scopedTenantId, fn) => {
    expect(scopedTenantId).toBe(expectedTenantId);
    return fn(tx as never);
  });
}

describe('ConversationsRepository', () => {
  const validConfig = new ConfigService<Env, true>({
    NODE_ENV: 'test',
    PORT: 3000,
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/amogelang',
    REDIS_URL: 'redis://localhost:6379',
  });

  const tenantId = '11111111-2222-4333-8444-555555555555';
  const customerId = '22222222-3333-4444-8555-666666666666';
  const customerIdentityId = '33333333-4444-4555-8666-777777777777';
  const row: ConversationRow = {
    id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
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

  let database: DatabaseService;
  let repository: ConversationsRepository;

  beforeEach(() => {
    database = new DatabaseService(validConfig);
    repository = new ConversationsRepository(database);
  });

  afterEach(async () => {
    await database.onModuleDestroy();
  });

  describe('findById', () => {
    it('scopes with withTenant and filters by tenantId and id', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.findById(tenantId, row.id);

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"id"');
      expect(query.params).toEqual([tenantId, row.id]);
    });
  });

  describe('findOpenByIdentity', () => {
    it('filters by tenantId, customerIdentityId, and non-closed status', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.findOpenByIdentity(tenantId, customerIdentityId);

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"customer_identity_id"');
      expect(query.sql).toContain('"status"');
      expect(query.params).toEqual([tenantId, customerIdentityId, 'closed']);
    });
  });

  describe('listByTenant', () => {
    it('orders by lastMessageAt descending inside withTenant', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.listByTenant(tenantId);

      expect(result).toEqual([row]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.orderBy).toHaveBeenCalledTimes(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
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
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.create(input);

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.insert).toHaveBeenCalledWith(conversations);
      expect(fake.values).toHaveBeenCalledWith(input);
      expect(fake.returning).toHaveBeenCalledTimes(1);
    });

    it('throws if insert returns no row', async () => {
      const fake = createInsertTx([]);
      mockWithTenant(database, tenantId, fake.tx);

      await expect(repository.create(input)).rejects.toThrow(
        'Failed to create conversation row',
      );
    });
  });

  describe('updateStatus', () => {
    it('updates status inside withTenant', async () => {
      const updated = { ...row, status: 'human_takeover' as const };
      const fake = createUpdateTx([updated]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.updateStatus(tenantId, row.id, 'human_takeover');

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
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.touchActivity(tenantId, row.id, {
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
