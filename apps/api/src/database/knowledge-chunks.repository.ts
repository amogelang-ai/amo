import { Inject, Injectable } from '@nestjs/common';
import { and, asc, cosineDistance, eq, sql } from 'drizzle-orm';
import { DatabaseService } from './database.service';
import {
  knowledgeChunks,
  type KnowledgeChunkRow,
  type NewKnowledgeChunkRow,
} from './schema';

export interface KnowledgeChunkSearchResult extends KnowledgeChunkRow {
  similarity: number;
}

/**
 * Repository for the RLS-enabled `knowledge_chunks` table.
 * All queries execute inside `withTenant()` with explicit `tenant_id` filters.
 */
@Injectable()
export class KnowledgeChunksRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async findById(tenantId: string, id: string): Promise<KnowledgeChunkRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [row] = await tx
        .select()
        .from(knowledgeChunks)
        .where(and(eq(knowledgeChunks.tenantId, tenantId), eq(knowledgeChunks.id, id)))
        .limit(1);
      return row;
    });
  }

  async listByDocument(
    tenantId: string,
    documentKey: string,
  ): Promise<KnowledgeChunkRow[]> {
    return this.database.withTenant(tenantId, async (tx) => {
      return tx
        .select()
        .from(knowledgeChunks)
        .where(
          and(
            eq(knowledgeChunks.tenantId, tenantId),
            eq(knowledgeChunks.documentKey, documentKey),
          ),
        )
        .orderBy(asc(knowledgeChunks.chunkIndex));
    });
  }

  async createMany(
    tenantId: string,
    inputs: NewKnowledgeChunkRow[],
  ): Promise<KnowledgeChunkRow[]> {
    if (inputs.length === 0) {
      return [];
    }

    return this.database.withTenant(tenantId, async (tx) => {
      return tx.insert(knowledgeChunks).values(inputs).returning();
    });
  }

  async searchSimilar(
    tenantId: string,
    queryEmbedding: number[],
    limit = 5,
  ): Promise<KnowledgeChunkSearchResult[]> {
    return this.database.withTenant(tenantId, async (tx) => {
      const similarity = sql<number>`1 - (${cosineDistance(knowledgeChunks.embedding, queryEmbedding)})`;
      return tx
        .select({
          id: knowledgeChunks.id,
          tenantId: knowledgeChunks.tenantId,
          documentKey: knowledgeChunks.documentKey,
          sourceTitle: knowledgeChunks.sourceTitle,
          chunkIndex: knowledgeChunks.chunkIndex,
          content: knowledgeChunks.content,
          metadata: knowledgeChunks.metadata,
          embedding: knowledgeChunks.embedding,
          createdAt: knowledgeChunks.createdAt,
          similarity,
        })
        .from(knowledgeChunks)
        .where(eq(knowledgeChunks.tenantId, tenantId))
        .orderBy(sql`${cosineDistance(knowledgeChunks.embedding, queryEmbedding)} ASC`)
        .limit(limit);
    });
  }

  async deleteByDocument(tenantId: string, documentKey: string): Promise<number> {
    return this.database.withTenant(tenantId, async (tx) => {
      const deleted = await tx
        .delete(knowledgeChunks)
        .where(
          and(
            eq(knowledgeChunks.tenantId, tenantId),
            eq(knowledgeChunks.documentKey, documentKey),
          ),
        )
        .returning({ id: knowledgeChunks.id });
      return deleted.length;
    });
  }
}
