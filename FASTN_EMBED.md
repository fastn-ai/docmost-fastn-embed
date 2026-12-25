# Docmost × fastn embed

This repo is a showcase of fastn embedded in [Docmost](https://github.com/docmost/docmost), the open-source wiki.

- **`main`** is Docmost `main` @ `b2157ae` (v0.98.x), unchanged. The `apps/server/src/ee` submodule is not included; the community build works without it.
- **`fastn-embed`** adds two commits on top:
  1. the Docmost change itself (the same commit as `mZeeDevv/docmost` branch `feat/fastn-integration-hub`, proposed upstream);
  2. this guide and the `fastn/` folder (workflows, build scripts, plan, issues, verification, video sources).

## Why it exists

Self-hosted Docmost teams ask for automatic copies of their spaces in their own storage (docmost/docmost#2819). Instead of one integration per vendor, Docmost gets one optional, off-by-default hub: each workspace connects its own apps inside Docmost, Docmost sends three small page events, and fastn runs the connected apps.

## What the demo shows

1. Acme's admin opens **Settings → Integrations → More apps (fastn)** and connects Google Drive and Google Sheets in the embedded hub.
2. Someone creates "Expense policy" in the Handbook space: a Markdown copy appears in Drive (`Docmost/Handbook/Expense policy.md`) and a row in the "Docmost page log" sheet, about 4 seconds later.
3. Editing the page sends one update per editing session; the same Drive file is updated.
4. Moving the page to trash moves the copy to `Archived`. Restricted pages are never sent.

```
 Docmost (Acme workspace)                    fastn                         Acme's apps
 ┌───────────────────────────┐   page event  ┌─────────────────────┐      ┌──────────────┐
 │ page created/updated/trash├──────────────►│ webhook trigger      ├─────►│ Google Drive │
 │  → BullMQ queue (debounce)│  signed, v1   │ (x-end-org-id)       │      └──────────────┘
 │                           │               │  → Acme's workflows  │      ┌──────────────┐
 │ Settings → More apps      │◄──────────────┤ hub iframe           ├─────►│ Google Sheets│
 │  (iframe, embed token)    │  embed token  └─────────────────────┘      └──────────────┘
 └───────────────────────────┘
```

## Files changed (integration commit)

| File | Purpose |
|---|---|
| `apps/server/src/integrations/fastn/fastn.module.ts` | Module; registers controller, listener, processor |
| `apps/server/src/integrations/fastn/fastn.service.ts` | `isEnabled()`, `mintToken()` (POST /v1/embed/token, creates the customer), `sendEvent()` (5 s timeout, never throws) |
| `apps/server/src/integrations/fastn/fastn-event.ts` | Builds the versioned event body and its deterministic id |
| `apps/server/src/integrations/fastn/fastn-signature.ts` | Standard Webhooks HMAC-SHA256 signing with Node's crypto |
| `apps/server/src/integrations/fastn/fastn.controller.ts` | `POST /integrations/fastn/status` and `/token`, admins only, `no-store` |
| `apps/server/src/integrations/fastn/fastn.listener.ts` | Page created/updated/soft-deleted → queue; updates debounced per page |
| `apps/server/src/integrations/fastn/fastn.processor.ts` | Loads the page fresh, skips restricted pages, adds Markdown when enabled, sends; 10/s limiter |
| `apps/server/src/integrations/fastn/*.spec.ts` | 32 tests (controller, service, signature, event, listener, processor) |
| `apps/server/src/integrations/queue/constants/queue.constants.ts` | `FASTN_QUEUE` and three job names |
| `apps/server/src/integrations/queue/queue.module.ts` | Registers the fastn queue (3 attempts, exponential backoff) |
| `apps/server/src/integrations/environment/environment.service.ts` | `FASTN_*` getters, all optional |
| `apps/server/src/integrations/environment/environment.validation.ts` | Validation for the optional URL and boolean settings |
| `apps/server/src/integrations/export/export.module.ts` | Exports `ExportService` so the Markdown export is reused |
| `apps/server/src/app.module.ts` | Imports `FastnModule` |
| `apps/client/src/features/integration/pages/fastn-hub.tsx` | Settings page with the hub iframe, resize and token refresh |
| `apps/client/src/features/integration/components/fastn-integration-row.tsx` | "More apps (fastn)" row, shown only when enabled |
| `apps/client/src/features/integration/components/fastn-integration-row.test.tsx` | 3 Vitest tests |
| `apps/client/src/features/integration/pages/integrations.tsx` | Adds the row for admins |
| `apps/client/src/features/integration/services/integration-service.ts` | `getFastnStatus()`, `getFastnToken()` |
| `apps/client/src/features/integration/queries/integration-query.ts` | `useFastnStatus()` |
| `apps/client/src/App.tsx` | Route `settings/integrations/fastn` |
| `apps/client/public/locales/en-US/translation.json` | New English strings |
| `.env.example` | Commented, empty `FASTN_*` placeholders |

## What's in `fastn/`

- `PLAN.md`: who is who, every fastn id, the event contract, env vars, decisions.
- `VERIFICATION.md`: test suites and the end-to-end run with execution ids.
- `ISSUES.md`: every hurdle (Part 1 fastn, Part 2 not fastn) with errors and workarounds.
- `workflows/`: the Drive, Sheets and folder-options workflow code (`lib/docmost-event.js` verifies signatures).
- `build/`: scripts that created the workflows, configs and test suites.
- `send-test-event.py`: fires signed test events (valid, duplicate, unknown customer, no key, bad signature).
- `video/`, `video-script.md`: slide and render sources for the demo video.
- `UPSTREAM_ISSUE.md`, `UPSTREAM_PR_BODY.md`: the upstream proposal texts.

## Status

- [x] Scope confirmed (Drive + Sheets), showcase repo created
- [x] Docmost running locally with Acme, Handbook and a restricted page
- [x] fastn key in `.env`
- [x] fastn side built and verified (42/42 cases)
- [x] Docmost module + client page + tests passing; lint and build clean
- [x] Apps connected as Acme
- [x] End to end with real Drive and Sheets (one update per edit session; restricted page never sent)
- [x] Guide written, secret scan clean, `ee` untouched
- [ ] Upstream PR: blocked, docmost/docmost only accepts PRs from collaborators; branch pushed to mZeeDevv/docmost
- [ ] Proposal issue on docmost/docmost, CLA
- [x] Video ≤ 90 s (48.6 s)
- [ ] Video approved and uploaded; links added
- [ ] Trackers updated
- [ ] Maintainer comments answered

## Setup

1. Follow Docmost's [development setup](https://docmost.com/docs/self-hosting/development) (Node 24+, Postgres, Redis).
2. Create a fastn API key and set in `.env`: `FASTN_API_KEY`, `FASTN_BASE_URL`, `FASTN_WEBHOOK_URL` (the webhook trigger URL), `FASTN_WEBHOOK_SECRET`, optionally `FASTN_IFRAME_CONFIG_ID`, `FASTN_SEND_PAGE_CONTENT=true`, `FASTN_UPDATE_DELAY_SECONDS=10`.
3. Store the same secret in fastn as `DOCMOST_WEBHOOK_SECRET`; import the workflows in `fastn/workflows/`.
4. Start Docmost, create a workspace and a space.

## Try it

1. As a workspace admin, open Settings → Integrations → More apps (fastn); connect Google Drive and Google Sheets; set "Spaces to copy".
2. Create, edit and trash a page in that space; check Drive and the sheet.
3. `python3 fastn/send-test-event.py` fires signed test events directly at the trigger.

## Top 3 known issues

1. fastn's webhook trigger cannot verify Standard Webhooks signatures, so each workflow checks the HMAC itself, in plain JavaScript (the sandbox has no crypto). ISSUES #2, #3.
2. Widgets created during workspace onboarding (GitLab, Asana) showed in the hub until disabled. ISSUES #8.
3. A customer's installation can't reuse the partner's connections, so per-customer testing needs a real OAuth as that customer. ISSUES #9.

## Links

- Upstream branch: [mZeeDevv/docmost, feat/fastn-integration-hub](https://github.com/mZeeDevv/docmost/tree/feat/fastn-integration-hub). docmost/docmost only accepts PRs from collaborators, so it goes upstream through a proposal issue first.
- Google Doc: [Docmost × fastn: how it was embedded](https://docs.google.com/document/d/1U1AbCfVbfvxyHsQDaWmNM2OvL0_q3RKStoSmPigtnzQ/edit) (fastn team Drive; the demo video is in the same folder).

## A note on page webhooks

Docmost's open-source code has no outgoing page webhooks: a search of the core finds "webhook" only for Stripe billing (docmost/docmost#2455 is closed, but its code is not in the core). This integration therefore adds its own small event sender, using the page events Docmost already emits internally.
