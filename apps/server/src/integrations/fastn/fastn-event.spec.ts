import {
  buildFastnEvent,
  buildFastnEventId,
  FastnEventPage,
} from './fastn-event';

const page: FastnEventPage = {
  id: '0c7f0d3e-0000-4000-8000-000000000001',
  slugId: 'abc123',
  title: 'Expense policy',
  spaceId: 'space-1',
  parentPageId: null,
  createdAt: new Date('2026-12-26T09:00:00Z'),
  updatedAt: new Date('2026-12-26T09:28:41Z'),
  deletedAt: null,
  space: { id: 'space-1', slug: 'handbook', name: 'Handbook' },
  lastUpdatedBy: { id: 'user-1', name: 'Jane Doe' },
};
const ctx = {
  customer: { id: 'docmost-ws-1', name: 'Acme' },
  url: 'https://docs.acme.test/s/handbook/p/expense-policy-abc123',
};

describe('buildFastnEvent', () => {
  it('carries version 1 and a deterministic id', () => {
    const a = buildFastnEvent('page.updated', page, ctx);
    const b = buildFastnEvent('page.updated', page, ctx);
    expect(a.version).toBe(1);
    expect(a.id).toMatch(/^evt_[0-9a-f]{32}$/);
    expect(a.id).toBe(b.id);
  });

  it('gives a new id for a new page state', () => {
    const a = buildFastnEvent('page.updated', page, ctx);
    const b = buildFastnEvent(
      'page.updated',
      { ...page, updatedAt: new Date('2026-12-26T09:30:00Z') },
      ctx,
    );
    expect(a.id).not.toBe(b.id);
  });

  it('builds the page body without markdown unless given', () => {
    const body = buildFastnEvent('page.created', page, ctx);
    expect(body.event).toBe('page.created');
    expect(body.occurredAt).toBe('2026-12-26T09:00:00.000Z');
    expect(body.customer).toEqual(ctx.customer);
    expect(body.page).toEqual({
      id: page.id,
      slugId: 'abc123',
      title: 'Expense policy',
      url: ctx.url,
      space: { id: 'space-1', slug: 'handbook', name: 'Handbook' },
      parentPageId: null,
      createdAt: '2026-12-26T09:00:00.000Z',
      updatedAt: '2026-12-26T09:28:41.000Z',
      lastUpdatedBy: { id: 'user-1', name: 'Jane Doe' },
    });
    expect(body.page).not.toHaveProperty('markdown');
  });

  it('includes markdown when given', () => {
    const body = buildFastnEvent('page.updated', page, {
      ...ctx,
      markdown: '# Expense policy',
    });
    expect(body.page.markdown).toBe('# Expense policy');
  });

  it('keeps page.deleted to id, slugId, title, space and deletedAt', () => {
    const deletedAt = new Date('2026-12-26T10:00:00Z');
    const body = buildFastnEvent('page.deleted', { ...page, deletedAt }, ctx);
    expect(Object.keys(body.page).sort()).toEqual(
      ['deletedAt', 'id', 'slugId', 'space', 'title'].sort(),
    );
    expect(body.id).toBe(buildFastnEventId('page.deleted', page.id, deletedAt));
  });
});
