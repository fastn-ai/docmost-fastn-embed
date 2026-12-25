import { createHash } from 'node:crypto';

export const FASTN_EVENT_VERSION = 1;

export type FastnEventName = 'page.created' | 'page.updated' | 'page.deleted';

export interface FastnEventPage {
  id: string;
  slugId: string;
  title: string | null;
  spaceId: string;
  parentPageId: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
  deletedAt?: Date | string | null;
  space?: { id: string; slug: string; name: string } | null;
  lastUpdatedBy?: { id: string; name: string | null } | null;
}

export interface FastnEventContext {
  customer: { id: string; name: string };
  url: string;
  markdown?: string;
}

export interface FastnEventBody {
  id: string;
  event: FastnEventName;
  version: number;
  occurredAt: string;
  customer: { id: string; name: string };
  page: Record<string, unknown>;
}

export function fastnEndOrgId(workspaceId: string): string {
  return `docmost-${workspaceId}`;
}

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return new Date(value).toISOString();
}

// Deterministic: the same page state always yields the same id, so retries
// and duplicate jobs dedupe at the receiver while a new edit gets a new id.
export function buildFastnEventId(
  event: FastnEventName,
  pageId: string,
  stamp: Date | string,
): string {
  const hash = createHash('sha256')
    .update(`${event}:${pageId}:${iso(stamp)}`)
    .digest('hex');
  return `evt_${hash.slice(0, 32)}`;
}

function spaceOf(page: FastnEventPage) {
  return page.space
    ? { id: page.space.id, slug: page.space.slug, name: page.space.name }
    : { id: page.spaceId, slug: null, name: null };
}

export function buildFastnEvent(
  event: FastnEventName,
  page: FastnEventPage,
  ctx: FastnEventContext,
): FastnEventBody {
  if (event === 'page.deleted') {
    const deletedAt = iso(page.deletedAt) ?? iso(page.updatedAt);
    return {
      id: buildFastnEventId(event, page.id, deletedAt),
      event,
      version: FASTN_EVENT_VERSION,
      occurredAt: deletedAt,
      customer: ctx.customer,
      page: {
        id: page.id,
        slugId: page.slugId,
        title: page.title ?? null,
        space: spaceOf(page),
        deletedAt,
      },
    };
  }

  const updatedAt = iso(page.updatedAt);
  const body: FastnEventBody = {
    id: buildFastnEventId(event, page.id, updatedAt),
    event,
    version: FASTN_EVENT_VERSION,
    occurredAt: event === 'page.created' ? iso(page.createdAt) : updatedAt,
    customer: ctx.customer,
    page: {
      id: page.id,
      slugId: page.slugId,
      title: page.title ?? null,
      url: ctx.url,
      space: spaceOf(page),
      parentPageId: page.parentPageId ?? null,
      createdAt: iso(page.createdAt),
      updatedAt,
      lastUpdatedBy: page.lastUpdatedBy
        ? { id: page.lastUpdatedBy.id, name: page.lastUpdatedBy.name }
        : null,
    },
  };

  if (ctx.markdown !== undefined) {
    body.page.markdown = ctx.markdown;
  }

  return body;
}
