import { Global, Module } from '@nestjs/common';
import { DatabaseService } from './database.service';
import { TenantsRepository } from './tenants.repository';

@Global()
@Module({
  providers: [DatabaseService, TenantsRepository],
  exports: [DatabaseService, TenantsRepository],
})
export class DatabaseModule {}
