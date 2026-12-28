import { Global, Module } from '@nestjs/common';
import { CustomersRepository } from './customers.repository';
import { DatabaseService } from './database.service';
import { TenantChannelsRepository } from './tenant-channels.repository';
import { TenantMembersRepository } from './tenant-members.repository';
import { TenantsRepository } from './tenants.repository';

@Global()
@Module({
  providers: [
    DatabaseService,
    TenantsRepository,
    TenantMembersRepository,
    TenantChannelsRepository,
    CustomersRepository,
  ],
  exports: [
    DatabaseService,
    TenantsRepository,
    TenantMembersRepository,
    TenantChannelsRepository,
    CustomersRepository,
  ],
})
export class DatabaseModule {}
