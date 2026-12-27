import { Module } from '@nestjs/common';
import { CALENDAR_ADAPTER } from './calendar-adapter.interface';
import { CHANNEL_ADAPTER } from './channel-adapter.interface';
import { NoopCalendarAdapter } from './stubs/noop-calendar.adapter';
import { NoopChannelAdapter } from './stubs/noop-channel.adapter';

@Module({
  providers: [
    {
      provide: CHANNEL_ADAPTER,
      useClass: NoopChannelAdapter,
    },
    {
      provide: CALENDAR_ADAPTER,
      useClass: NoopCalendarAdapter,
    },
  ],
  exports: [CHANNEL_ADAPTER, CALENDAR_ADAPTER],
})
export class AdaptersModule {}
