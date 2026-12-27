import { Body, Controller, type INestApplication, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createZodDto } from 'nestjs-zod';
import request from 'supertest';
import { z } from 'zod';
import { CALENDAR_ADAPTER, type CalendarAdapter } from '../src/adapters/calendar-adapter.interface';
import { CHANNEL_ADAPTER, type ChannelAdapter } from '../src/adapters/channel-adapter.interface';
import { AppModule } from '../src/app.module';

class EchoDto extends createZodDto(
  z.object({
    name: z.string().min(2),
  }),
) {}

@Controller('test-zod')
class TestZodController {
  @Post()
  echo(@Body() body: EchoDto) {
    return body;
  }
}

describe('App E2E (Health, Zod Validation, Adapter DI)', () => {
  let app: INestApplication | undefined;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [TestZodController],
    }).compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET /health returns 200 OK with service status', async () => {
    const response = await request(app!.getHttpServer()).get('/health').expect(200);

    expect(response.body).toMatchObject({
      status: 'ok',
      service: 'api',
    });
    expect(typeof response.body.timestamp).toBe('string');
  });

  it('validates DTOs globally using ZodValidationPipe', async () => {
    await request(app!.getHttpServer())
      .post('/test-zod')
      .send({ name: 'A' })
      .expect(400);

    const valid = await request(app!.getHttpServer())
      .post('/test-zod')
      .send({ name: 'Amo' })
      .expect(201);

    expect(valid.body).toEqual({ name: 'Amo' });
  });

  it('wires ChannelAdapter and CalendarAdapter DI tokens', () => {
    const channelAdapter = app!.get<ChannelAdapter>(CHANNEL_ADAPTER);
    const calendarAdapter = app!.get<CalendarAdapter>(CALENDAR_ADAPTER);

    expect(channelAdapter.channelType).toBe('whatsapp');
    expect(calendarAdapter.provider).toBe('google');
  });
});
