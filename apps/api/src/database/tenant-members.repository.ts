import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DatabaseService } from './database.service';
import {
  tenantMembers,
  type NewTenantMemberRow,
  type TenantMemberRow,
} from './schema';

/**
 * Repository for the RLS-enabled `tenant_members` table.
 * All queries execute inside `withTenant()` with explicit `tenant_id` filters.
 */
@Injectable()
export class TenantMembersRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async findById(tenantId: string, id: string): Promise<TenantMemberRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [member] = await tx
        .select()
        .from(tenantMembers)
        .where(and(eq(tenantMembers.tenantId, tenantId), eq(tenantMembers.id, id)))
        .limit(1);
      return member;
    });
  }

  async findByEmail(tenantId: string, email: string): Promise<TenantMemberRow | undefined> {
    const normalizedEmail = email.trim().toLowerCase();
    return this.database.withTenant(tenantId, async (tx) => {
      const [member] = await tx
        .select()
        .from(tenantMembers)
        .where(and(eq(tenantMembers.tenantId, tenantId), eq(tenantMembers.email, normalizedEmail)))
        .limit(1);
      return member;
    });
  }

  async listByTenant(tenantId: string): Promise<TenantMemberRow[]> {
    return this.database.withTenant(tenantId, async (tx) => {
      return tx.select().from(tenantMembers).where(eq(tenantMembers.tenantId, tenantId));
    });
  }

  async create(input: NewTenantMemberRow): Promise<TenantMemberRow> {
    const normalizedInput: NewTenantMemberRow = {
      ...input,
      email: input.email.trim().toLowerCase(),
    };

    return this.database.withTenant(normalizedInput.tenantId, async (tx) => {
      const [created] = await tx.insert(tenantMembers).values(normalizedInput).returning();
      if (!created) {
        throw new Error('Failed to create tenant member row');
      }
      return created;
    });
  }
}
