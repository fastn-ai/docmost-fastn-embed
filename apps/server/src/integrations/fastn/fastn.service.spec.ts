import { FastnService } from './fastn.service';
import { buildFastnEvent } from './fastn-event';
import { signDelivery } from './fastn-signature';

function env(overrides: Record<string, unknown> = {}) {
  const values = {
    getFastnApiKey: () => 'test-api-key',
    getFastnBaseUrl: () => 'https://api.fastn.test',
    getFastnWebhookUrl: () => 'https://webhooks.fastn.test/hook',
    getFastnWebhookSecret: () => 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw',
    getFastnIframeConfigId: () => 'eic_1',
    ...overrides,
  };
  return values as any;
}

function response(status: number, body: unknown = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  } as Response;
}

const event = buildFastnEvent(
  'page.updated',
  {
    id: 'page-1',
    slugId: 'abc123',
    title: 'Expense policy',
    spaceId: 'space-1',
    parentPageId: null,
    createdAt: '2026-12-26T09:00:00Z',
    updatedAt: '2026-12-26T09:28:41Z',
  },
  { customer: { id: 'docmost-ws-1', name: 'Acme' }, url: 'https://x/p/1' },
);

describe('FastnService', () => {
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn();
    global.fetch = fetchMock as any;
  });

  describe('sendEvent', () => {
    it('posts the signed event with the customer header', async () => {
      fetchMock.mockResolvedValue(response(200));
      jest.spyOn(Date, 'now').mockReturnValue(1614265330 * 1000);
      const service = new FastnService(env());

      await expect(service.sendEvent('ws-1', event)).resolves.toBe('sent');

      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('https://webhooks.fastn.test/hook');
      expect(init.headers).toMatchObject({
        'content-type': 'application/json',
        'x-api-key': 'test-api-key',
        'x-end-org-id': 'docmost-ws-1',
        'webhook-id': event.id,
        'webhook-timestamp': '1614265330',
      });
      expect(init.headers['webhook-signature']).toBe(
        signDelivery(
          'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw',
          event.id,
          1614265330,
          init.body,
        ),
      );
      expect(JSON.parse(init.body)).toEqual(event);
      (Date.now as jest.Mock).mockRestore();
    });

    it('omits the signature when no secret is set', async () => {
      fetchMock.mockResolvedValue(response(200));
      const service = new FastnService(
        env({ getFastnWebhookSecret: () => '' }),
      );

      await service.sendEvent('ws-1', event);

      expect(fetchMock.mock.calls[0][1].headers).not.toHaveProperty(
        'webhook-signature',
      );
    });

    it('keeps the same webhook-id across retries', async () => {
      fetchMock.mockResolvedValue(response(200));
      const service = new FastnService(env());

      await service.sendEvent('ws-1', event);
      await service.sendEvent('ws-1', event);

      expect(fetchMock.mock.calls[0][1].headers['webhook-id']).toBe(
        fetchMock.mock.calls[1][1].headers['webhook-id'],
      );
    });

    it('asks for a retry on network errors and 5xx', async () => {
      const service = new FastnService(env());
      fetchMock.mockRejectedValueOnce(new Error('timeout'));
      await expect(service.sendEvent('ws-1', event)).resolves.toBe('retry');
      fetchMock.mockResolvedValueOnce(response(500));
      await expect(service.sendEvent('ws-1', event)).resolves.toBe('retry');
    });

    it('drops a 400 for a workspace that is not a customer yet', async () => {
      fetchMock.mockResolvedValue(
        response(400, 'docmost-ws-1 is not a customer of this org'),
      );
      const service = new FastnService(env());
      await expect(service.sendEvent('ws-1', event)).resolves.toBe('dropped');
    });

    it('sends nothing without a webhook URL', async () => {
      const service = new FastnService(env({ getFastnWebhookUrl: () => '' }));
      await expect(service.sendEvent('ws-1', event)).resolves.toBe('dropped');
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});
