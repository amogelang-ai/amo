import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DatabaseService } from './database.service';
import type { ChannelType } from './schema';

export interface ResolvedChannelTenant {
  tenantId: string;
  credentialsEncrypted: string;
}

export interface ResolvedCalendarWatchTenant {
  tenantId: string;
  calendarConnectionId: string;
}

@Injectable()
export class PreTenantLookupRepository {
  constructor(private readonly database: DatabaseService) {}

  async resolveChannelTenant(
    channelType: ChannelType,
    externalId: string,
  ): Promise<ResolvedChannelTenant | undefined> {
    const result = await this.database.db.execute<{
      tenant_id: string;
      credentials_encrypted: string;
    }>(
      sql`SELECT tenant_id, credentials_encrypted
          FROM public.resolve_channel_tenant(${channelType}::channel_type, ${externalId})`,
    );

    const row = result.rows[0];
    if (!row) {
      return undefined;
    }

    return {
      tenantId: row.tenant_id,
      credentialsEncrypted: row.credentials_encrypted,
    };
  }

  async resolveCalendarWatchTenant(
    watchChannelId: string,
  ): Promise<ResolvedCalendarWatchTenant | undefined> {
    const result = await this.database.db.execute<{
      tenant_id: string;
      calendar_connection_id: string;
    }>(
      sql`SELECT tenant_id, calendar_connection_id
          FROM public.resolve_calendar_watch_tenant(${watchChannelId})`,
    );

    const row = result.rows[0];
    if (!row) {
      return undefined;
    }

    return {
      tenantId: row.tenant_id,
      calendarConnectionId: row.calendar_connection_id,
    };
  }
}
