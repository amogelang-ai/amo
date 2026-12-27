import { Controller, Get } from '@nestjs/common';
import { HealthResponseDto, healthResponseSchema } from './health.dto';

@Controller('health')
export class HealthController {
  @Get()
  getHealth(): HealthResponseDto {
    return healthResponseSchema.parse({
      status: 'ok',
      service: 'api',
      timestamp: new Date().toISOString(),
    });
  }
}
