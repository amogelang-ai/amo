import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  vector,
} from 'drizzle-orm/pg-core';
import { tenants } from './tenants.schema';

/**
 * Embedding vector dimension used by `knowledge_chunks.embedding`.
 * Update this before generating/running migrations if switching embedding models.
 */
export const EMBEDDING_DIMENSIONS = 1536;

/**
 * RLS-enabled tenant-scoped table storing unstructured FAQ/policy Markdown
 * chunks and their embeddings for pgvector RAG retrieval.
 *
 * Requires the `vector` extension (`CREATE EXTENSION IF NOT EXISTS vector;`).
 * The HNSW cosine index is deferred to the final custom security/index migration.
 */
export const knowledgeChunks = pgTable(
  'knowledge_chunks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    documentKey: text('document_key').notNull(),
    sourceTitle: text('source_title'),
    chunkIndex: integer('chunk_index').notNull(),
    content: text('content').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}).notNull(),
    embedding: vector('embedding', { dimensions: EMBEDDING_DIMENSIONS }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('knowledge_chunks_tenant_doc_idx').on(table.tenantId, table.documentKey),
  ],
);

export type KnowledgeChunkRow = typeof knowledgeChunks.$inferSelect;
export type NewKnowledgeChunkRow = typeof knowledgeChunks.$inferInsert;
