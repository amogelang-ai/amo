import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { DatabaseService } from './database.service';
import {
  availabilityRules,
  type AvailabilityRuleRow,
  type NewAvailabilityRuleRow,
} from './schema';

export type UpdateAvailabilityRuleInput = Partial<
  Omit<NewAvailabilityRuleRow, 'id' | 'tenantId' | 'createdAt'>
>;

/**
 * Repository for the RLS-enabled `availability_rules` table.
 * All queries execute inside `withTenant()` with explicit `tenant_id` filters.
 */
@Injectable()
export class AvailabilityRulesRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async findById(tenantId: string, id: string): Promise<AvailabilityRuleRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [row] = await tx
        .select()
        .from(availabilityRules)
        .where(
          and(
            eq(availabilityRules.tenantId, tenantId),
            eq(availabilityRules.id, id),
          ),
        )
        .limit(1);
      return row;
    });
  }

  async listByTenant(tenantId: string): Promise<AvailabilityRuleRow[]> {
    return this.database.withTenant(tenantId, async (tx) => {
      return tx
        .select()
        .from(availabilityRules)
        .where(eq(availabilityRules.tenantId, tenantId))
        .orderBy(asc(availabilityRules.dayOfWeek), asc(availabilityRules.startMinutes));
    });
  }

  async listEnabledByDay(
    tenantId: string,
    dayOfWeek: number,
  ): Promise<AvailabilityRuleRow[]> {
    return this.database.withTenant(tenantId, async (tx) => {
      return tx
        .select()
        .from(availabilityRules)
        .where(
          and(
            eq(availabilityRules.tenantId, tenantId),
            eq(availabilityRules.dayOfWeek, dayOfWeek),
            eq(availabilityRules.isEnabled, true),
          ),
        )
        .orderBy(asc(availabilityRules.startMinutes));
    });
  }

  async create(input: NewAvailabilityRuleRow): Promise<AvailabilityRuleRow> {
    return this.database.withTenant(input.tenantId, async (tx) => {
      const [created] = await tx
        .insert(availabilityRules)
        .values(input)
        .returning();
      if (!created) {
        throw new Error('Failed to create availability rule row');
      }
      return created;
    });
  }

  async update(
    tenantId: string,
    id: string,
    patch: UpdateAvailabilityRuleInput,
  ): Promise<AvailabilityRuleRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [updated] = await tx
        .update(availabilityRules)
        .set({ ...patch, updatedAt: new Date() })
        .where(
          and(
            eq(availabilityRules.tenantId, tenantId),
            eq(availabilityRules.id, id),
          ),
        )
        .returning();
      return updated;
    });
  }

  async setEnabled(
    tenantId: string,
    id: string,
    isEnabled: boolean,
  ): Promise<AvailabilityRuleRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [updated] = await tx
        .update(availabilityRules)
        .set({ isEnabled, updatedAt: new Date() })
        .where(
          and(
            eq(availabilityRules.tenantId, tenantId),
            eq(availabilityRules.id, id),
          ),
        )
        .returning();
      return updated;
    });
  }
}
