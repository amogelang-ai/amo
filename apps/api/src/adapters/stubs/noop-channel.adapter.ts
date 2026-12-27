import { Injectable } from '@nestjs/common';
import type {
  ChannelAdapter,
  ChannelCredentials,
  NormalizedInboundMessage,
  OutboundMessage,
  SendMessageResult,
  WebhookHeaders,
} from '../channel-adapter.interface';

/**
 * M0 placeholder ChannelAdapter stub wired for DI until M1 implements WhatsAppAdapter.
 */
@Injectable()
export class NoopChannelAdapter implements ChannelAdapter<ChannelCredentials> {
  readonly channelType = 'whatsapp' as const;

  async verifySignature(_headers: WebhookHeaders, _rawBody: Buffer | string): Promise<boolean> {
    throw new Error('ChannelAdapter.verifySignature is not implemented yet (planned for M1)');
  }

  async parseInbound(_rawPayload: unknown): Promise<NormalizedInboundMessage[]> {
    throw new Error('ChannelAdapter.parseInbound is not implemented yet (planned for M1)');
  }

  async sendMessage(
    _credentials: ChannelCredentials,
    _message: OutboundMessage,
  ): Promise<SendMessageResult> {
    throw new Error('ChannelAdapter.sendMessage is not implemented yet (planned for M1)');
  }
}
