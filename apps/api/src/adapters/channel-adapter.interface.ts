export type ChannelType = 'whatsapp' | 'web' | 'email';

export type WebhookHeaders = Record<string, string | string[] | undefined>;

export type ChannelCredentials = Record<string, unknown>;

export interface NormalizedInboundMessage {
  channelType: ChannelType;
  channelExternalId: string;
  externalMessageId: string;
  externalThreadId?: string;
  senderIdentifier: string;
  senderName?: string;
  text: string;
  timestamp: Date;
  metadata?: Record<string, unknown>;
  rawPayload: unknown;
}

export interface OutboundMessage {
  recipientIdentifier: string;
  text: string;
  replyToMessageId?: string;
  metadata?: Record<string, unknown>;
}

export interface SendMessageResult {
  externalMessageId?: string;
  rawResponse?: unknown;
}

export const CHANNEL_ADAPTER = Symbol('CHANNEL_ADAPTER');

/**
 * Stateless channel contract isolating messaging providers (WhatsApp V1, Web/Email later)
 * from core backend orchestration.
 */
export interface ChannelAdapter<TCredentials = ChannelCredentials> {
  readonly channelType: ChannelType;

  verifySignature(headers: WebhookHeaders, rawBody: Buffer | string): Promise<boolean>;

  parseInbound(rawPayload: unknown): Promise<NormalizedInboundMessage[]>;

  sendMessage(credentials: TCredentials, message: OutboundMessage): Promise<SendMessageResult>;
}
