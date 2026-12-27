export type CalendarProvider = 'google' | 'outlook';

export interface CalendarOAuthTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: Date;
  tokenType?: string;
  scope?: string;
}

export interface CalendarConnectionContext {
  calendarConnectionId: string;
  calendarId: string;
  tokens: CalendarOAuthTokens;
}

export interface CalendarDateRange {
  start: Date;
  end: Date;
}

export interface BusyBlock {
  start: Date;
  end: Date;
}

export interface CalendarOperationResult {
  /** Present when the provider adapter refreshed OAuth tokens during the call. */
  updatedTokens?: CalendarOAuthTokens;
}

export interface BusyBlocksResult extends CalendarOperationResult {
  busyBlocks: BusyBlock[];
}

export interface CreateCalendarBookingInput {
  title: string;
  description?: string;
  start: Date;
  end: Date;
  timezone: string;
  attendeeEmail?: string;
}

export interface CreateCalendarBookingResult extends CalendarOperationResult {
  externalEventId: string;
}

export type CancelCalendarBookingResult = CalendarOperationResult;

export interface RegisterWatchInput {
  webhookUrl: string;
  channelId: string;
}

export interface RegisterWatchResult extends CalendarOperationResult {
  channelId: string;
  resourceId: string;
  expiresAt: Date;
}

export interface StopWatchInput {
  channelId: string;
  resourceId: string;
}

export type StopWatchResult = CalendarOperationResult;

export interface ChangedCalendarEvent {
  externalEventId: string;
  status: 'confirmed' | 'cancelled';
  start?: Date;
  end?: Date;
  summary?: string;
}

export interface ListChangedEventsResult extends CalendarOperationResult {
  events: ChangedCalendarEvent[];
  nextSyncToken: string;
}

export const CALENDAR_ADAPTER = Symbol('CALENDAR_ADAPTER');

/**
 * Stateless calendar provider contract (Google Calendar V1, Outlook later).
 * Returns raw busy blocks and manages events/watches; business availability rules live in core services.
 */
export interface CalendarAdapter {
  readonly provider: CalendarProvider;

  getBusyBlocks(
    ctx: CalendarConnectionContext,
    range: CalendarDateRange,
  ): Promise<BusyBlocksResult>;

  createBooking(
    ctx: CalendarConnectionContext,
    input: CreateCalendarBookingInput,
  ): Promise<CreateCalendarBookingResult>;

  cancelBooking(
    ctx: CalendarConnectionContext,
    externalEventId: string,
  ): Promise<CancelCalendarBookingResult>;

  registerWatch(
    ctx: CalendarConnectionContext,
    input: RegisterWatchInput,
  ): Promise<RegisterWatchResult>;

  stopWatch(ctx: CalendarConnectionContext, input: StopWatchInput): Promise<StopWatchResult>;

  listChangedEvents(
    ctx: CalendarConnectionContext,
    syncToken?: string | null,
  ): Promise<ListChangedEventsResult>;
}
