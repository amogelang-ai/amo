import { createHmac } from 'node:crypto';
import { WhatsAppAdapter } from './whatsapp.adapter';
import { Logger } from '@nestjs/common';

describe('WhatsAppAdapter', () => {
  const APP_SECRET = 'test-meta-app-secret';
  const originalEnv = process.env;
  const originalFetch = global.fetch;

  let adapter: WhatsAppAdapter;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      META_APP_SECRET: APP_SECRET,
      META_GRAPH_API_VERSION: 'v26.0',
    };
    adapter = new WhatsAppAdapter();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  function signBody(body: Buffer | string, secret = APP_SECRET): string {
    return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
  }

  describe('verifySignature', () => {
    it('returns true for a valid X-Hub-Signature-256 header with a Buffer body', async () => {
      const rawBody = Buffer.from(JSON.stringify({ hello: 'world' }), 'utf8');
      const signature = signBody(rawBody);

      await expect(
        adapter.verifySignature({ 'X-Hub-Signature-256': signature }, rawBody),
      ).resolves.toBe(true);
    });

    it('returns true for a valid X-Hub-Signature-256 header with a string body', async () => {
      const rawBody = JSON.stringify({ hello: 'world' });
      const signature = signBody(rawBody);

      await expect(
        adapter.verifySignature({ 'x-hub-signature-256': signature }, rawBody),
      ).resolves.toBe(true);
    });

    it('returns false when signature is invalid or signed with wrong secret', async () => {
      const rawBody = Buffer.from(JSON.stringify({ hello: 'world' }), 'utf8');
      const badSignature = signBody(rawBody, 'wrong-secret');

      await expect(
        adapter.verifySignature(
          { 'x-hub-signature-256': badSignature },
          rawBody,
        ),
      ).resolves.toBe(false);
    });

    it('returns false when header is missing or malformed', async () => {
      const rawBody = Buffer.from('{}', 'utf8');

      await expect(adapter.verifySignature({}, rawBody)).resolves.toBe(false);
      await expect(
        adapter.verifySignature({ 'x-hub-signature-256': 'md5=abc' }, rawBody),
      ).resolves.toBe(false);
    });

    it('returns false when META_APP_SECRET is not configured', async () => {
      delete process.env.META_APP_SECRET;
      const unconfiguredAdapter = new WhatsAppAdapter();
      const rawBody = Buffer.from('{}', 'utf8');

      await expect(
        unconfiguredAdapter.verifySignature(
          { 'x-hub-signature-256': signBody(rawBody) },
          rawBody,
        ),
      ).resolves.toBe(false);
    });
  });

  describe('parseInbound', () => {
    it('normalizes a standard inbound text message', async () => {
      const payload = {
        object: 'whatsapp_business_account',
        entry: [
          {
            id: 'waba-1',
            changes: [
              {
                field: 'messages',
                value: {
                  messaging_product: 'whatsapp',
                  metadata: {
                    display_phone_number: '15550000000',
                    phone_number_id: 'phone-id-123',
                  },
                  contacts: [
                    {
                      profile: { name: 'Jane Doe' },
                      wa_id: '27821234567',
                    },
                  ],
                  messages: [
                    {
                      from: '27821234567',
                      id: 'wamid.test.1',
                      timestamp: '1735450000',
                      type: 'text',
                      text: { body: 'Hi, I want to book a haircut' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      };

      const result = await adapter.parseInbound(payload);
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        channelType: 'whatsapp',
        channelExternalId: 'phone-id-123',
        externalMessageId: 'wamid.test.1',
        senderIdentifier: '27821234567',
        senderName: 'Jane Doe',
        text: 'Hi, I want to book a haircut',
        timestamp: new Date(1735450000 * 1000),
      });
    });

    it('falls back to from_user_id (BSUID) when phone number is omitted', async () => {
      const payload = {
        object: 'whatsapp_business_account',
        entry: [
          {
            id: 'waba-1',
            changes: [
              {
                field: 'messages',
                value: {
                  metadata: { phone_number_id: 'phone-id-123' },
                  contacts: [
                    {
                      profile: { name: 'Username User' },
                      user_id: 'bsuid-999',
                    },
                  ],
                  messages: [
                    {
                      from_user_id: 'bsuid-999',
                      id: 'wamid.test.bsuid',
                      timestamp: '1735450000',
                      type: 'text',
                      text: { body: 'Hello via username' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      };

      const result = await adapter.parseInbound(payload);
      expect(result).toHaveLength(1);
      expect(result[0]?.senderIdentifier).toBe('bsuid-999');
      expect(result[0]?.senderName).toBe('Username User');
    });

    it('returns [] for status-only webhooks', async () => {
      const payload = {
        object: 'whatsapp_business_account',
        entry: [
          {
            id: 'waba-1',
            changes: [
              {
                field: 'messages',
                value: {
                  metadata: { phone_number_id: 'phone-id-123' },
                  statuses: [{ id: 'wamid.1', status: 'delivered' }],
                },
              },
            ],
          },
        ],
      };

      await expect(adapter.parseInbound(payload)).resolves.toEqual([]);
    });

    it('returns [] for malformed payloads', async () => {
      await expect(adapter.parseInbound({ invalid: true })).resolves.toEqual(
        [],
      );
    });
  });

  describe('sendMessage', () => {
    it('posts a text message to Meta Graph API and returns externalMessageId', async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({
          messages: [{ id: 'wamid.out.1' }],
        }),
        text: jest.fn().mockResolvedValue('{}'),
      });
      global.fetch = mockFetch as unknown as typeof fetch;

      const result = await adapter.sendMessage(
        { phoneNumberId: 'phone-id-123', accessToken: 'meta-token' },
        {
          recipientIdentifier: '27821234567',
          text: 'Hi! What time works best?',
          replyToMessageId: 'wamid.test.1',
        },
      );

      expect(result).toEqual({ externalMessageId: 'wamid.out.1' });
      expect(mockFetch).toHaveBeenCalledWith(
        'https://graph.facebook.com/v26.0/phone-id-123/messages',
        expect.objectContaining({
          method: 'POST',
          headers: {
            Authorization: 'Bearer meta-token',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: '27821234567',
            type: 'text',
            text: { preview_url: false, body: 'Hi! What time works best?' },
            context: { message_id: 'wamid.test.1' },
          }),
        }),
      );
    });
  });
});