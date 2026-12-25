jest.mock('@sindresorhus/slugify', () => ({
  __esModule: true,
  default: (value: string) => value.toLowerCase().replace(/\s+/g, '-'),
}));

import { FastnProcessor } from './fastn.processor';
import { QueueJob } from '../queue/constants';

const basePage = {
  id: 'page-1',
  slugId: 'abc123',
  title: 'Expense policy',
  spaceId: 'space-1',
  workspaceId: 'ws-1',
  parentPageId: null,
  createdAt: new Date('2026-12-26T09:00:00Z'),
  updatedAt: new Date('2026-12-26T09:28:41Z'),
  deletedAt: null,
  space: { id: 'space-1', slug: 'handbook', name: 'Handbook' },
  lastUpdatedBy: { id: 'user-1', name: 'Jane Doe' },
};

function setup(
  opts: { restricted?: boolean; sendContent?: boolean; page?: any } = {},
) {
  const fastnService = {
    canSendEvents: () => true,
    sendEvent: jest.fn().mockResolvedValue('sent'),
  };
  const environmentService = {
    isFastnPageContentEnabled: () => !!opts.sendContent,
  };
  const domainService = { getUrl: () => 'https://docs.acme.test' };
  const pageRepo = {
    findById: jest.fn().mockResolvedValue(opts.page ?? basePage),
  };
  const pagePermissionRepo = {
    hasRestrictedAncestor: jest.fn().mockResolvedValue(!!opts.restricted),
  };
  const workspaceRepo = {
    findById: jest
      .fn()
      .mockResolvedValue({ id: 'ws-1', name: 'Acme', hostname: null }),
  };
  const exportService = {
    exportPage: jest.fn().mockResolvedValue('# Expense policy\n\nBody'),
  };
  const processor = new FastnProcessor(
    fastnService as any,
    environmentService as any,
    domainService as any,
    pageRepo as any,
    pagePermissionRepo as any,
    workspaceRepo as any,
    exportService as any,
  );
  return { processor, fastnService, pageRepo, exportService };
}

const job = (name: string) => ({ name, data: { pageId: 'page-1' } }) as any;

describe('FastnProcessor', () => {
  it('never sends a restricted page', async () => {
    const { processor, fastnService } = setup({ restricted: true });
    await processor.process(job(QueueJob.FASTN_PAGE_UPDATED));
    expect(fastnService.sendEvent).not.toHaveBeenCalled();
  });

  it('sends metadata only when page content is disabled', async () => {
    const { processor, fastnService, exportService, pageRepo } = setup();
    await processor.process(job(QueueJob.FASTN_PAGE_UPDATED));

    expect(pageRepo.findById.mock.calls[0][1].includeContent).toBe(false);
    expect(exportService.exportPage).not.toHaveBeenCalled();
    const [workspaceId, body] = fastnService.sendEvent.mock.calls[0];
    expect(workspaceId).toBe('ws-1');
    expect(body.event).toBe('page.updated');
    expect(body.customer).toEqual({ id: 'docmost-ws-1', name: 'Acme' });
    expect(body.page.url).toBe(
      'https://docs.acme.test/s/handbook/p/expense-policy-abc123',
    );
    expect(body.page).not.toHaveProperty('markdown');
  });

  it('includes markdown when page content is enabled', async () => {
    const { processor, fastnService } = setup({ sendContent: true });
    await processor.process(job(QueueJob.FASTN_PAGE_CREATED));
    expect(fastnService.sendEvent.mock.calls[0][1].page.markdown).toBe(
      '# Expense policy\n\nBody',
    );
  });

  it('sends page.deleted only for trashed pages', async () => {
    const live = setup();
    await live.processor.process(job(QueueJob.FASTN_PAGE_DELETED));
    expect(live.fastnService.sendEvent).not.toHaveBeenCalled();

    const trashed = setup({
      page: { ...basePage, deletedAt: new Date('2026-12-26T10:00:00Z') },
    });
    await trashed.processor.process(job(QueueJob.FASTN_PAGE_DELETED));
    expect(trashed.fastnService.sendEvent.mock.calls[0][1].event).toBe(
      'page.deleted',
    );
  });

  it('skips updates for pages that were trashed meanwhile', async () => {
    const { processor, fastnService } = setup({
      page: { ...basePage, deletedAt: new Date() },
    });
    await processor.process(job(QueueJob.FASTN_PAGE_UPDATED));
    expect(fastnService.sendEvent).not.toHaveBeenCalled();
  });

  it('throws so the queue retries a failed delivery', async () => {
    const { processor, fastnService } = setup();
    fastnService.sendEvent.mockResolvedValue('retry');
    await expect(
      processor.process(job(QueueJob.FASTN_PAGE_UPDATED)),
    ).rejects.toThrow();
  });
});
