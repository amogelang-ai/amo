import { ConfigService } from '@nestjs/config';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Env } from '../config/env.schema';
import { DatabaseService } from './database.service';
import { MessagesRepository } from './messages.repository';
import { messages, type MessageRow, type NewMessageRow } from './schema';

const pgDialect = new PgDialect();

function createSelectTx(rows: MessageRow[]) {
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

function createInsertTx(rows: MessageRow[]) {
  const returning = jest.fn(async () => rows);
  const values = jest.fn(() => ({ returning }));
  const insert = jest.fn(() => ({ values }));

  return { tx: { insert }, insert, values, returning };
}

function createDeleteTx(rows: { id: string }[]) {
  const capturedConditions: (SQL | undefined)[] = [];
  const returning = jest.fn(async () => rows);
  const where = jest.fn((condition: SQL | undefined) => {
    capturedConditions.push(condition);
    return { returning };
  });
  const del = jest.fn(() => ({ where }));

  return { tx: { delete: del }, delete: del, where, returning, capturedConditions };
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

describe('MessagesRepository', () => {
  const validConfig = new ConfigService<Env, true>({
    NODE_ENV: 'test',
    PORT: 3000,
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/amogelang',
    REDIS_URL: 'redis://localhost:6379',
  });

  const tenantId = '11111111-2222-4333-8444-555555555555';
  const conversationId = '22222222-3333-4444-8555-666666666666';
  const customerIdentityId = '33333333-4444-4555-8666-777777777777';
  const row: MessageRow = {
    id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    tenantId,
    conversationId,
    customerIdentityId,
    direction: 'inbound',
    senderType: 'customer',
    content: 'Hi, do you have slots tomorrow morning?',
    externalMessageId: 'wamid.HBgLMjcxMjM0NTY3OBIA',
    metadata: {},
    createdAt: new Date('2026-12-28T03:00:00.000Z'),
  };

  let database: DatabaseService;
  let repository: MessagesRepository;

  beforeEach(() => {
    database = new DatabaseService(validConfig);
    repository = new MessagesRepository(database);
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

  describe('findByExternalId', () => {
    it('filters by tenantId and externalMessageId inside withTenant', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.findByExternalId(tenantId, row.externalMessageId!);

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"external_message_id"');
      expect(query.params).toEqual([tenantId, row.externalMessageId]);
    });
  });

  describe('listByConversation', () => {
    it('orders by createdAt ascending inside withTenant', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.listByConversation(tenantId, conversationId);

      expect(result).toEqual([row]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.orderBy).toHaveBeenCalledTimes(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"conversation_id"');
      expect(query.params).toEqual([tenantId, conversationId]);
    });
  });

  describe('create', () => {
    const input: NewMessageRow = {
      tenantId,
      conversationId,
      customerIdentityId,
      direction: 'inbound',
      senderType: 'customer',
      content: 'Hi, do you have slots tomorrow morning?',
      externalMessageId: 'wamid.HBgLMjcxMjM0NTY3OBIA',
    };

    it('inserts inside withTenant and returns the created row', async () => {
      const fake = createInsertTx([row]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.create(input);

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.insert).toHaveBeenCalledWith(messages);
      expect(fake.values).toHaveBeenCalledWith(input);
      expect(fake.returning).toHaveBeenCalledTimes(1);
    });

    it('throws if insert returns no row', async () => {
      const fake = createInsertTx([]);
      mockWithTenant(database, tenantId, fake.tx);

      await expect(repository.create(input)).rejects.toThrow('Failed to create message row');
    });
  });

  describe('deleteByConversationId', () => {
    it('deletes matching messages inside withTenant and returns count', async () => {
      const fake = createDeleteTx([{ id: row.id }]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const count = await repository.deleteByConversationId(tenantId, conversationId);

      expect(count).toBe(1);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.delete).toHaveBeenCalledWith(messages);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"conversation_id"');
      expect(query.params).toEqual([tenantId, conversationId]);
    });
  });
});
