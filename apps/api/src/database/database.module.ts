import { Global, Module } from '@nestjs/common';
import { DatabaseService } from './database.service';
import { TenantMembersRepository } from './tenant-members.repository';
import { TenantsRepository } from './tenants.repository';

@Global()
@Module({
  providers: [DatabaseService, TenantsRepository, TenantMembersRepository],
  exports: [DatabaseService, TenantsRepository, TenantMembersRepository],
})
export class DatabaseModule {}
