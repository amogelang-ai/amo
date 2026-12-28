import { Global, Module } from '@nestjs/common';
import { ConversationsRepository } from './conversations.repository';
import { CatalogItemsRepository } from './catalog-items.repository';
import { KnowledgeChunksRepository } from './knowledge-chunks.repository';
import { AvailabilityRulesRepository } from './availability-rules.repository';
import { BookingsRepository } from './bookings.repository';
import { TenantCalendarConnectionsRepository } from './tenant-calendar-connections.repository';
import { MessagesRepository } from './messages.repository';
import { CustomerIdentitiesRepository } from './customer-identities.repository';
import { CustomersRepository } from './customers.repository';
import { DatabaseService } from './database.service';
import { TenantChannelsRepository } from './tenant-channels.repository';
import { TenantMembersRepository } from './tenant-members.repository';
import { TenantsRepository } from './tenants.repository';
import { PreTenantLookupRepository } from './pre-tenant-lookup.repository';

@Global()
@Module({
  providers: [
    DatabaseService,
    TenantsRepository,
    TenantMembersRepository,
    TenantChannelsRepository,
    CustomersRepository,
    CustomerIdentitiesRepository,
    ConversationsRepository,
    MessagesRepository,
    CatalogItemsRepository,
    KnowledgeChunksRepository,
    TenantCalendarConnectionsRepository,
    AvailabilityRulesRepository,
    BookingsRepository,
    PreTenantLookupRepository,
  ],
  exports: [
    DatabaseService,
    TenantsRepository,
    TenantMembersRepository,
    TenantChannelsRepository,
    CustomersRepository,
    CustomerIdentitiesRepository,
    ConversationsRepository,
    MessagesRepository,
    CatalogItemsRepository,
    KnowledgeChunksRepository,
    TenantCalendarConnectionsRepository,
    AvailabilityRulesRepository,
    BookingsRepository,
    PreTenantLookupRepository,
  ],
})
export class DatabaseModule {}
