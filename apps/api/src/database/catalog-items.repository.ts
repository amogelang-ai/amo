import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { DatabaseService } from './database.service';
import {
  catalogItems,
  type CatalogItemRow,
  type NewCatalogItemRow,
} from './schema';

export type UpdateCatalogItemInput = Partial<
  Omit<NewCatalogItemRow, 'id' | 'tenantId' | 'createdAt'>
>;

/**
 * Repository for the RLS-enabled `catalog_items` table.
 * All queries execute inside `withTenant()` with explicit `tenant_id` filters.
 */
@Injectable()
export class CatalogItemsRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async findById(tenantId: string, id: string): Promise<CatalogItemRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [row] = await tx
        .select()
        .from(catalogItems)
        .where(and(eq(catalogItems.tenantId, tenantId), eq(catalogItems.id, id)))
        .limit(1);
      return row;
    });
  }

  async listActiveByTenant(tenantId: string): Promise<CatalogItemRow[]> {
    return this.database.withTenant(tenantId, async (tx) => {
      return tx
        .select()
        .from(catalogItems)
        .where(and(eq(catalogItems.tenantId, tenantId), eq(catalogItems.isActive, true)))
        .orderBy(asc(catalogItems.name));
    });
  }

  async listByTenant(tenantId: string): Promise<CatalogItemRow[]> {
    return this.database.withTenant(tenantId, async (tx) => {
      return tx
        .select()
        .from(catalogItems)
        .where(eq(catalogItems.tenantId, tenantId))
        .orderBy(asc(catalogItems.name));
    });
  }

  async create(input: NewCatalogItemRow): Promise<CatalogItemRow> {
    return this.database.withTenant(input.tenantId, async (tx) => {
      const [created] = await tx.insert(catalogItems).values(input).returning();
      if (!created) {
        throw new Error('Failed to create catalog item row');
      }
      return created;
    });
  }

  async update(
    tenantId: string,
    id: string,
    patch: UpdateCatalogItemInput,
  ): Promise<CatalogItemRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [updated] = await tx
        .update(catalogItems)
        .set({ ...patch, updatedAt: new Date() })
        .where(and(eq(catalogItems.tenantId, tenantId), eq(catalogItems.id, id)))
        .returning();
      return updated;
    });
  }

  async setActive(
    tenantId: string,
    id: string,
    isActive: boolean,
  ): Promise<CatalogItemRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [updated] = await tx
        .update(catalogItems)
        .set({ isActive, updatedAt: new Date() })
        .where(and(eq(catalogItems.tenantId, tenantId), eq(catalogItems.id, id)))
        .returning();
      return updated;
    });
  }
}
