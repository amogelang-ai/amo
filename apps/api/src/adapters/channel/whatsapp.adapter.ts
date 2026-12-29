import { Injectable, Logger } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import {
  ChannelAdapter,
  ChannelCredentials,
  NormalizedInboundMessage,
  OutboundMessage,
  SendMessageResult,
  WebhookHeaders,
} from '../channel-adapter.interface';

const whatsappWebhookSchema = z.object({
  object: z.literal('whatsapp_business_account'),
  entry: z.array(
    z.object({
      id: z.string(),
      changes: z.array(
        z.object({
          field: z.string(),
          value: z.object({
            messaging_product: z.literal('whatsapp').optional(),
            metadata: z.object({
              display_phone_number: z.string().optional(),
              phone_number_id: z.string().min(1),
            }),
            contacts: z
              .array(
                z.object({
                  profile: z
                    .object({
                      name: z.string().optional(),
                    })
                    .optional(),
                  wa_id: z.string().optional(),
                  user_id: z.string().optional(),
                }),
              )
              .optional(),
            messages: z
              .array(
                z.object({
                  from: z.string().optional(),
                  from_user_id: z.string().optional(),
                  id: z.string().min(1),
                  timestamp: z.string(),
                  type: z.string(),
                  text: z
                    .object({
                      body: z.string(),
                    })
                    .optional(),
                }),
              )
              .optional(),
            statuses: z.array(z.unknown()).optional(),
          }),
        }),
      ),
    }),
  ),
});

const whatsappCredentialsSchema = z.object({
  phoneNumberId: z.string().min(1),
  accessToken: z.string().min(1),
});

@Injectable()
export class WhatsAppAdapter implements ChannelAdapter<ChannelCredentials> {
  readonly channelType = 'whatsapp' as const;
  private readonly logger = new Logger(WhatsAppAdapter.name);

  private readonly appSecret: string;
  private readonly graphApiVersion: string;

  constructor() {
    this.appSecret = process.env.META_APP_SECRET ?? '';
    this.graphApiVersion = process.env.META_GRAPH_API_VERSION ?? 'v26.0';
  }

  async verifySignature(
    headers: WebhookHeaders,
    rawBody: string | Buffer,
  ): Promise<boolean> {
    if (!this.appSecret) {
      this.logger.warn('META_APP_SECRET is not set; rejecting webhook signature.');
      return false;
    }

    const headerValue = this.getHeaderCaseInsensitive(
      headers,
      'x-hub-signature-256',
    );
    if (!headerValue || !headerValue.startsWith('sha256=')) {
      return false;
    }

    const bodyBuffer = Buffer.isBuffer(rawBody)
      ? rawBody
      : Buffer.from(rawBody, 'utf8');

    const providedHex = headerValue.slice('sha256='.length);
    const expectedHex = createHmac('sha256', this.appSecret)
      .update(bodyBuffer)
      .digest('hex');

    const providedBuf = Buffer.from(providedHex, 'hex');
    const expectedBuf = Buffer.from(expectedHex, 'hex');

    if (providedBuf.length !== expectedBuf.length) {
      return false;
    }

    return timingSafeEqual(providedBuf, expectedBuf);
  }

  async parseInbound(rawPayload: unknown): Promise<NormalizedInboundMessage[]> {
    const parsed = whatsappWebhookSchema.safeParse(rawPayload);
    if (!parsed.success) {
      this.logger.warn(
        `Ignored malformed WhatsApp webhook payload: ${parsed.error.message}`,
      );
      return [];
    }

    const inbound: NormalizedInboundMessage[] = [];

    for (const entry of parsed.data.entry) {
      for (const change of entry.changes) {
        if (change.field !== 'messages') {
          continue;
        }

        const { metadata, contacts, messages } = change.value;
        if (!messages || messages.length === 0) {
          continue;
        }

        const contactById = new Map<string, string>();
        for (const contact of contacts ?? []) {
          const name = contact.profile?.name;
          if (!name) continue;
          if (contact.wa_id) contactById.set(contact.wa_id, name);
          if (contact.user_id) contactById.set(contact.user_id, name);
        }

        for (const msg of messages) {
          const senderIdentifier = msg.from ?? msg.from_user_id;
          if (!senderIdentifier) {
            this.logger.warn(
              `Skipping message ${msg.id}: missing both from and from_user_id`,
            );
            continue;
          }

          if (msg.type !== 'text' || !msg.text?.body) {
            this.logger.debug(
              `Skipping unsupported WhatsApp message type "${msg.type}" (${msg.id})`,
            );
            continue;
          }

          const unixSeconds = Number(msg.timestamp);
          const timestamp = Number.isFinite(unixSeconds)
            ? new Date(unixSeconds * 1000)
            : new Date();

          inbound.push({
            channelType: 'whatsapp',
            channelExternalId: metadata.phone_number_id,
            externalMessageId: msg.id,
            senderIdentifier,
            senderName: contactById.get(senderIdentifier),
            text: msg.text.body,
            timestamp,
            metadata: {
              whatsappMessageType: msg.type,
              fromPhoneNumber: msg.from,
              fromUserId: msg.from_user_id,
              displayPhoneNumber: metadata.display_phone_number,
            },
            rawPayload,
          });
        }
      }
    }

    return inbound;
  }

  async sendMessage(
    channelCredentials: ChannelCredentials,
    message: OutboundMessage,
  ): Promise<SendMessageResult> {
    const creds = whatsappCredentialsSchema.parse(channelCredentials);
    const url = `https://graph.facebook.com/${this.graphApiVersion}/${creds.phoneNumberId}/messages`;

    const payload: Record<string, unknown> = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: message.recipientIdentifier,
      type: 'text',
      text: {
        preview_url: false,
        body: message.text,
      },
    };

    if (message.replyToMessageId) {
      payload.context = {
        message_id: message.replyToMessageId,
      };
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${creds.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorBody = await response.text().catch(() => '');
      throw new Error(
        `Meta WhatsApp sendMessage failed (${response.status}): ${errorBody}`,
      );
    }

    const data = (await response.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
    };

    return {
      externalMessageId: data.messages?.[0]?.id ?? '',
    };
  }

  private getHeaderCaseInsensitive(
    headers: WebhookHeaders,
    target: string,
  ): string | undefined {
    const lowerTarget = target.toLowerCase();
    for (const [key, value] of Object.entries(headers)) {
      if (key.toLowerCase() === lowerTarget) {
        return Array.isArray(value) ? value[0] : value;
      }
    }
    return undefined;
  }
}