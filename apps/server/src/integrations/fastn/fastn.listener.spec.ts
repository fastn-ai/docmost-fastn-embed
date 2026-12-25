import { FastnListener } from './fastn.listener';
import { QueueJob } from '../queue/constants';

function setup(canSend = true) {
  const queue = { addBulk: jest.fn().mockResolvedValue([]) };
  const fastnService = { canSendEvents: () => canSend } as any;
  const environmentService = { getFastnUpdateDelaySeconds: () => 120 } as any;
  const listener = new FastnListener(
    fastnService,
    environmentService,
    queue as any,
  );
  return { listener, queue };
}

describe('FastnListener', () => {
  it('enqueues nothing when fastn is not configured', async () => {
    const { listener, queue } = setup(false);
    await listener.handlePageCreated({ pageIds: ['p1'], workspaceId: 'ws-1' });
    await listener.handlePageUpdated({ pageIds: ['p1'], workspaceId: 'ws-1' });
    await listener.handlePageSoftDeleted({
      pageIds: ['p1'],
      workspaceId: 'ws-1',
    });
    expect(queue.addBulk).not.toHaveBeenCalled();
  });

  it('enqueues one job per page for bulk events', async () => {
    const { listener, queue } = setup();
    await listener.handlePageCreated({
      pageIds: ['p1', 'p2', 'p3'],
      workspaceId: 'ws-1',
    });
    const jobs = queue.addBulk.mock.calls[0][0];
    expect(jobs.map((j) => j.data.pageId)).toEqual(['p1', 'p2', 'p3']);
    expect(jobs.every((j) => j.name === QueueJob.FASTN_PAGE_CREATED)).toBe(
      true,
    );
  });

  it('debounces page.updated per page with the configured delay', async () => {
    const { listener, queue } = setup();
    await listener.handlePageUpdated({
      pageIds: ['p1'],
      workspaceId: undefined,
    });
    await listener.handlePageUpdated({
      pageIds: ['p1'],
      workspaceId: undefined,
    });

    const first = queue.addBulk.mock.calls[0][0][0];
    const second = queue.addBulk.mock.calls[1][0][0];
    expect(first.name).toBe(QueueJob.FASTN_PAGE_UPDATED);
    expect(first.opts.delay).toBe(120 * 1000);
    // Same deduplication id: BullMQ keeps one job while the first is pending.
    expect(first.opts.deduplication.id).toBe('fastn-page-updated-p1');
    expect(second.opts.deduplication.id).toBe(first.opts.deduplication.id);
  });

  it('never throws when the queue is unavailable', async () => {
    const { listener, queue } = setup();
    queue.addBulk.mockRejectedValue(new Error('redis down'));
    await expect(
      listener.handlePageSoftDeleted({ pageIds: ['p1'], workspaceId: 'ws-1' }),
    ).resolves.toBeUndefined();
  });
});
