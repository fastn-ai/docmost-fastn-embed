I'm Hamza, an engineer at fastn (fastn.ai). This PR adds an optional integration with fastn.

It's a draft and a proposal: I'm happy to change its structure, or to close it if it isn't a fit for Docmost.

## Why

Self-hosted teams have asked to keep copies of their spaces in their own storage automatically (#2819), and more broadly to connect Docmost to the other tools they use. Building one integration per vendor (Drive, SharePoint, Sheets, Teams, …) is a lot of surface to maintain. This adds one optional, off-by-default hub in the AGPL core instead: each workspace admin connects their own apps inside Docmost, Docmost sends three small page events, and fastn runs the connected apps.

It doesn't touch, import from or depend on anything under `ee`, and it needs no database migration.

## What it adds

- **Settings → Integrations → More apps (fastn)**, for workspace admins only. The row appears only when the instance has `FASTN_API_KEY` set. The page renders fastn's hub in an iframe; the server mints a short-lived embed token for the signed-in admin's workspace (`POST /api/integrations/fastn/token`). The API key never reaches the browser.
- **Page events** `page.created`, `page.updated`, `page.deleted` (moved to trash). A listener on Docmost's existing `PAGE_CREATED` / `PAGE_UPDATED` / `PAGE_SOFT_DELETED` events only enqueues BullMQ jobs on a new `{fastn-queue}`; the processor reads the page fresh and sends the event. Nothing is sent inside a request or a transaction.
  - `page.updated` fires on every editor autosave, so it is deduplicated per page with a delay (`FASTN_UPDATE_DELAY_SECONDS`, default 120): a typing session becomes one event.
  - Bulk events (imports, copies) become one job per page, with a limiter of 10 deliveries a second.
  - Network errors and 5xx are retried 3 times with backoff; a 400 for a workspace that hasn't opened the hub yet is dropped at debug level.
- **Versioned, signed events.** Every body has `"version": 1` and a deterministic `id` (the same page state gives the same id, so retries dedupe). With `FASTN_WEBHOOK_SECRET` set, each delivery is signed with HMAC-SHA256 using the [Standard Webhooks](https://www.standardwebhooks.com) headers (`webhook-id`, `webhook-timestamp`, `webhook-signature`), with Node's `crypto` and no new dependency.

## What data leaves Docmost, and when

- Nothing at all while `FASTN_API_KEY` (or `FASTN_WEBHOOK_URL`) is empty.
- By default, page metadata only: id, slugId, title, link, space (id, slug, name), parentPageId, createdAt, updatedAt, and the last editor's id and display name.
- The page body as Markdown (via the existing `ExportService`) only when the instance admin sets `FASTN_SEND_PAGE_CONTENT=true`.
- Pages with page-level restrictions (on the page or an ancestor, `PagePermissionRepo.hasRestrictedAncestor`) are never sent.
- No emails, comments or attachments.

## Admin docs

The repo has no docs folder, so here is the self-hosting documentation. I can open a follow-up PR to the docs site if you'd like it there.

**Enabling it** (all optional; the feature is off unless the first three are set):

| Variable | What it is | Default |
|---|---|---|
| `FASTN_API_KEY` | API key from your fastn workspace. Server-side only. | empty (off) |
| `FASTN_BASE_URL` | fastn API base URL | empty |
| `FASTN_WEBHOOK_URL` | fastn webhook trigger URL that receives page events | empty |
| `FASTN_WEBHOOK_SECRET` | Signs deliveries. `whsec_<base64>` (the key is the decoded part) or a raw string. Recommended. | empty (unsigned) |
| `FASTN_IFRAME_CONFIG_ID` | Optional hub appearance config | empty |
| `FASTN_SEND_PAGE_CONTENT` | Include the page body as Markdown | `false` |
| `FASTN_UPDATE_DELAY_SECONDS` | Wait after the last edit before sending `page.updated` | `120` |

**Where and who:** Settings → Integrations → More apps (fastn), workspace admins and owners. Members get 403.

**Events** (one fastn customer per workspace, `docmost-<workspaceId>`, in the `x-end-org-id` header):

```json
{
  "id": "evt_3f9a1c…",
  "event": "page.updated",
  "version": 1,
  "occurredAt": "2026-12-26T09:28:41.000Z",
  "customer": { "id": "docmost-<workspaceId>", "name": "Acme" },
  "page": {
    "id": "<uuid>", "slugId": "<slugId>", "title": "Expense policy",
    "url": "<workspace URL>/s/handbook/p/expense-policy-<slugId>",
    "space": { "id": "<uuid>", "slug": "handbook", "name": "Handbook" },
    "parentPageId": null,
    "createdAt": "…", "updatedAt": "…",
    "lastUpdatedBy": { "id": "<uuid>", "name": "Jane Doe" },
    "markdown": "# Expense policy\n…"
  }
}
```

`page.created` has the same shape; `page.deleted` has only `id`, `slugId`, `title`, `space` and `deletedAt`. `markdown` is present only with `FASTN_SEND_PAGE_CONTENT=true`. Versioning rule: fields are only ever added within a version; renaming, removing or changing the meaning of one means `version: 2`.

**Verifying a delivery:** recompute `base64(HMAC_SHA256(key, "<webhook-id>.<webhook-timestamp>.<raw body>"))`, compare it in constant time with the `v1,` value in `webhook-signature`, and reject timestamps more than 5 minutes old. `webhook-id` equals the body `id` and stays the same across retries.

**Turning it off:** clear `FASTN_API_KEY` and restart.

**Troubleshooting:** 401 from the token endpoint means signed out (or, in the server log, a wrong `FASTN_BASE_URL`/key); 403 means not an admin (or a key without rights); 503 means no key; an empty hub means no apps are published in the fastn workspace; no events means the queue (Redis) isn't running or the workspace's admin hasn't opened the hub yet ("not a customer").

## Changed files

| File | Purpose |
|---|---|
| `apps/server/src/integrations/fastn/fastn.module.ts` | Module |
| `…/fastn/fastn.service.ts` | `isEnabled`, `mintToken`, `sendEvent`; 5 s timeout, never throws |
| `…/fastn/fastn-event.ts` | Versioned body and deterministic id |
| `…/fastn/fastn-signature.ts` | Standard Webhooks signing |
| `…/fastn/fastn.controller.ts` | `status` and `token`, admins only, `Cache-Control: no-store` |
| `…/fastn/fastn.listener.ts` | Page events → queue (debounced updates) |
| `…/fastn/fastn.processor.ts` | Loads the page, skips restricted pages, sends |
| `…/fastn/*.spec.ts` | 32 tests |
| `integrations/queue/constants/queue.constants.ts`, `queue.module.ts` | `{fastn-queue}` and job names |
| `integrations/environment/environment.service.ts`, `environment.validation.ts` | Optional `FASTN_*` settings |
| `integrations/export/export.module.ts` | Exports `ExportService` for reuse |
| `app.module.ts` | Imports `FastnModule` |
| `apps/client/src/features/integration/pages/fastn-hub.tsx` | Hub page (iframe, resize, token refresh) |
| `…/components/fastn-integration-row.tsx` (+ `.test.tsx`) | Row shown only when enabled; 3 Vitest tests |
| `…/pages/integrations.tsx`, `…/services/integration-service.ts`, `…/queries/integration-query.ts`, `App.tsx` | Row, API calls, route |
| `apps/client/public/locales/en-US/translation.json` | English strings only |
| `.env.example` | Commented, empty placeholders |

Notes for review: event delivery uses plain `fetch` with `AbortSignal.timeout(5000)` because the target URL comes from env, not from users; happy to switch to the `integrations/outbound` agent if you prefer. The new queue is separate from `{integration-queue}` so its jobs don't compete with `IntegrationProcessor`.

## How to test locally

1. Set the `FASTN_*` variables above and restart.
2. As an admin, open Settings → Integrations → More apps (fastn) and connect an app (for example Google Drive).
3. Create, edit and trash a page; with `FASTN_UPDATE_DELAY_SECONDS=10` the edit arrives as one `page.updated` ten seconds after the last keystroke.
4. Clear `FASTN_API_KEY`: the row disappears and nothing is enqueued.

## Results (run locally; the repo has no PR CI)

| Check | Result |
|---|---|
| `pnpm build` | 4/4 tasks succeeded |
| New server tests (`src/integrations/fastn`) | 6 suites, 32 tests passed |
| Full server suite (`apps/server`, jest) | 2797 passed, 13 failed in 12 suites; the same 12 suites and 13 tests fail on unchanged `main` (b2157ae) in this environment without the `ee` submodule, so no new failures |
| Client tests (`src/features/integration`, vitest, Node 26) | 4 files, 22 tests passed (3 new) |
| ESLint (changed server and client files) | clean |
| Prettier (new files) | clean |

End to end against a real fastn workspace with Google Drive and Google Sheets: create → Markdown copy and a log row in about 4 s; an editing session → exactly one update to the same file; editing a restricted page → nothing sent; trash → copy archived, signature verified.

Demo video (49 s): to be linked.

## CLA

I'll sign the CLA if the bot asks, once confirmed with my employer.
