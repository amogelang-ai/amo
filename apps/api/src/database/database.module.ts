import { Global, Module } from '@nestjs/common';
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
  ],
  exports: [
    DatabaseService,
    TenantsRepository,
    TenantMembersRepository,
    TenantChannelsRepository,
  ],
})
export class DatabaseModule {}
