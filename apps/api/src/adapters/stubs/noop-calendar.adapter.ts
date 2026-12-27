import { Injectable } from '@nestjs/common';
import type {
  BusyBlocksResult,
  CalendarAdapter,
  CalendarConnectionContext,
  CalendarDateRange,
  CancelCalendarBookingResult,
  CreateCalendarBookingInput,
  CreateCalendarBookingResult,
  ListChangedEventsResult,
  RegisterWatchInput,
  RegisterWatchResult,
  StopWatchInput,
  StopWatchResult,
} from '../calendar-adapter.interface';

/**
 * M0 placeholder CalendarAdapter stub wired for DI until M1 implements GoogleCalendarAdapter.
 */
@Injectable()
export class NoopCalendarAdapter implements CalendarAdapter {
  readonly provider = 'google' as const;

  async getBusyBlocks(
    _ctx: CalendarConnectionContext,
    _range: CalendarDateRange,
  ): Promise<BusyBlocksResult> {
    throw new Error('CalendarAdapter.getBusyBlocks is not implemented yet (planned for M1)');
  }

  async createBooking(
    _ctx: CalendarConnectionContext,
    _input: CreateCalendarBookingInput,
  ): Promise<CreateCalendarBookingResult> {
    throw new Error('CalendarAdapter.createBooking is not implemented yet (planned for M1)');
  }

  async cancelBooking(
    _ctx: CalendarConnectionContext,
    _externalEventId: string,
  ): Promise<CancelCalendarBookingResult> {
    throw new Error('CalendarAdapter.cancelBooking is not implemented yet (planned for M1)');
  }

  async registerWatch(
    _ctx: CalendarConnectionContext,
    _input: RegisterWatchInput,
  ): Promise<RegisterWatchResult> {
    throw new Error('CalendarAdapter.registerWatch is not implemented yet (planned for M1)');
  }

  async stopWatch(
    _ctx: CalendarConnectionContext,
    _input: StopWatchInput,
  ): Promise<StopWatchResult> {
    throw new Error('CalendarAdapter.stopWatch is not implemented yet (planned for M1)');
  }

  async listChangedEvents(
    _ctx: CalendarConnectionContext,
    _syncToken?: string | null,
  ): Promise<ListChangedEventsResult> {
    throw new Error('CalendarAdapter.listChangedEvents is not implemented yet (planned for M1)');
  }
}
