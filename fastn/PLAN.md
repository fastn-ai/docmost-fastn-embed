# Docmost × fastn: plan

## Who
- Hamza Khattak (fastn, GitHub `mZeeDevv`): builds and owns the PR.
- Abdulrahman: PIP owner, accepts D10. Khalid: CLA sign-off, `fastn-ai` repo creation.
- Docmost: Philip Okugbe (LinkedIn request pending since 19 Dec).

## Demo promise
When an Acme admin connects Google Drive in Docmost's Settings → Integrations → More apps, every page created or edited in the *Handbook* space is saved as Markdown in Acme's Drive, and trashed pages move to an `Archived` folder.

## Scope decisions (GATE A)
- Apps: Google Drive (Markdown copies, `Archived` folder) + Google Sheets (page-log row per event). No Teams.
- Upstream issue + PR: on hold (Hamza, 24 Dec). Focus = working embed in the fork, built with the `product_integration_surface` skill, then video + doc.
- Showcase repo: https://github.com/fastn-ai/docmost-fastn-embed (public, created by Hamza/mZeeDevv 24 Dec 2026). main = `0b1605f` "Docmost v0.98.x (main @ b2157ae), unchanged". Local clone ~/docmost-fastn/showcase. Upstream clone (inspection) ~/docmost-fastn/docmost.
- CLA: decide when the PR is opened (Hamza, 24 Dec). Don't sign before he says so.
- Gates: Hamza (24 Dec) said build, test and wire everything without asking for approval. Still draft-only for anything posted upstream, Slack, trackers; never deploy to Live; secrets only via the API-key form / .env.
- fastn API key: Hamza chose to use a **Live** key (fsk_live_…, 24 Dec), explicitly overriding the "test key only" rule. It was pasted in chat, so rotate it after the demo. Stored only in docmost/.env (gitignored).
- fastn workspace: `personal_9c9048ed9a7147457a48` ("Hamza.khattak+docmost's Organization"), env `test`, plan launch (2 connectors per widget). Onboarding record lists GitLab + Asana as picked apps; we follow the instructions instead.

## Upstream
- Base: `docmost/docmost` main @ `b2157ae` (refactor: align page notification recipients (#2960)), v0.98.2
- Proposal issue: _not opened yet (GATE A)_
- PR: _not opened_

## Event contract (v1)
See instructions §6.4. Summary:
- Events: `page.created`, `page.updated` (debounced, `FASTN_UPDATE_DELAY_SECONDS`, default 120, demo 10), `page.deleted` (soft delete / trash).
- Headers: `x-api-key`, `x-end-org-id: docmost-<workspaceId>`, `webhook-id` (= body `id`), `webhook-timestamp`, `webhook-signature` (only with `FASTN_WEBHOOK_SECRET`).
- `id` = `evt_` + first 32 hex of `sha256("<event>:<page.id>:<updatedAt|deletedAt>")`.
- `version: 1`; only add fields within a version.
- `markdown` only with `FASTN_SEND_PAGE_CONTENT=true`; restricted pages never sent.
- Sample payloads per event: _to add after the code is built and URL format confirmed against `buildPageUrl`._

## Env vars
`FASTN_API_KEY`, `FASTN_BASE_URL`, `FASTN_WEBHOOK_URL`, `FASTN_WEBHOOK_SECRET`, `FASTN_IFRAME_CONFIG_ID`, `FASTN_SEND_PAGE_CONTENT` (false), `FASTN_UPDATE_DELAY_SECONDS` (120).

## fastn ids
Workspace `personal_9c9048ed9a7147457a48` (env `test`, plan launch). API `https://api.fastn.dev`. Built 24 Dec 2026 with integration_builder v40; Hamza pre-approved every gate.

**Connectors** (community, OAuth2): Google Drive `771fd846-8d4e-4cef-8045-571d3a0eafcc` (`googleDrive`), Google Sheets `38d254e2-b92e-44f4-81cd-8251fd9373d9` (`googleSheets`). Partner-pool connections (production, `sandbox: null`) are named "default" and belong to Hamza's Google account.

**Webhook trigger (one for all customers)**
- `f674077c-afe8-4387-af47-bc9010afc76a` "Docmost page events", `API_KEY` auth, ACTIVE.
- URL `https://webhooks.fastn.dev/prod/triggers/personal_9c9048ed9a7147457a48/webhooks/f674077c-afe8-4387-af47-bc9010afc76a`, which is `FASTN_WEBHOOK_URL` in docmost/.env.
- Routes go to `wf_37b2779069ab` and `wf_061793911b64`, each with tenantResolver header `x-end-org-id`.
- Dedup is `additionalConfig.uniquePayloadFieldPath: "id"`: a repeat delivery gets `409 deduplicated`. Each flow also skips an event id it already handled (`fastn.state`).
- The trigger is deliberately NOT in any widget's `trigger_ids` (multi-tenancy.md §11).
- Signatures: the trigger cannot verify them, so each flow checks Standard Webhooks HMAC itself (ISSUES #2). The secret is fastn secret `DOCMOST_WEBHOOK_SECRET` (`sec_64f336a6925d`, env `test`), the same value as `FASTN_WEBHOOK_SECRET` in docmost/.env (`whsec_<base64>`, so the key is the decoded part). Neither copy was ever printed.

**Workflows** (all `MULTI_TENANT`, instant tier, published; code in `fastn/workflows/`, built by `fastn/build/create_workflows.py`)

| Workflow | Id | Published version |
|---|---|---|
| `docmost-drive-page-copies` "Docmost to Google Drive: page copies" | `wf_37b2779069ab` | v8 `wv_a8ada74a927d` |
| `docmost-sheets-page-log` "Docmost to Google Sheets: page log" | `wf_061793911b64` | v7 `wv_f9248e00bdaf` |
| `docmost-drive-folder-options` (Drive folder dropdown) | `wf_fb74e9c62ef3` | v6 `wv_27622753e1a5` |
| `docmost-probe-echo` (temporary header probe) | `wf_8fa6395a0217` | deleted after use |

**Widgets** (both active and enabled; one connector each)
- Google Drive `wgt_37b73d75ecb9`, config template `cfg_c2c663813d1b`. Settings:
  - `driveFolderId`: a select fed by `wf_fb74e9c62ef3`; the default `__auto__` creates or reuses a "Docmost" folder in My Drive;
  - `spaces`: text.
- Google Sheets `wgt_a6da192e1f00`, config template `cfg_6b6b9aa1b34c`. Settings:
  - `spreadsheet`: link or id; empty creates "Docmost page log";
  - `spaces`: text.
- "Spaces to copy" takes space slugs, names or ids, separated by commas. Empty means every space.
- The onboarding widgets GitLab `wgt_de57dacfe476` and Asana `wgt_461d94617c0e` are now `enabled: false` and `allowedEndOrgIds: []`, so they stay out of Docmost's hub. They were not deleted.

**Hub branding**
- Iframe config `eic_20c25f136c5e` "Docmost More apps": title "More apps", neutral greys, Inter font, insights and AI chat hidden. This is `FASTN_IFRAME_CONFIG_ID`.

**Customers**
- Real Acme: `docmost-01a2a927-56e2-73f8-8b91-990502cad8da` (fastn `83340191-a4e9-4f61-a8b4-f1bb919ef2ea`), created by Docmost's own token mint. Drive and Sheets were connected in the hub at about 18:40 UTC on 24 Dec. Its "Docmost page log" spreadsheet is `1AYDlSEw_WD1WB1iKtIrG6_Z3kWQJ9tjotiJ4wuct0Sg`, created by the flow.
- Test customer `docmost-test-acme` (fastn `541e685d-23cb-4499-a1be-39e5e9c32a6b`), created with `POST /v1/embed/token createIfMissing`. Unused, because its installations cannot reuse the partner's connections (ISSUES #9).
- Self-install tests on the partner org use Hamza's pool connections:
  - Drive `inst_f7f716d89ad6` (config `cfg_0ddaf26346f0`: `__auto__`, spaces `handbook`);
  - Sheets `inst_1839a83c80b8` (config `cfg_d90e91b4d2a8`: the test spreadsheet `1ZO9Mbk2XLwJQ1cIIUfKQKoxLAweKDA37tQfbejsVS2E`, spaces `handbook`).
  - To test a real delivery, send `x-end-org-id: personal_9c9048ed9a7147457a48`.

**Test cases**
- Draft `tcr_823dd474a8f8` (D01–D18, S01–S14, O01–O10) is pending approval. The same cases are attached to the workflows, so they show as "not reviewed".
- Mock stubs added for the error and empty cases: Drive `listFiles`, Drive `uploadFile`, Sheets `appendValues`, Sheets `getSpreadsheet`.

**Drive layout:** `<root>/<Space name>/<Page title>.md` and `<root>/Archived/`.
- The root folder carries `appProperties.docmostRoot=1`, a space folder `docmostSpaceId`, and the Archived folder `docmostArchive=1`.
- Each page file carries `appProperties.docmostPageId`. That is the page → file mapping, so a rename or a move to another space updates the same file, and a restored page moves back out of Archived on its next edit.
- If a title is renamed to `"`, `/` or `\`, those characters become `'` and `-` in the file name.

### Sample payloads (as sent by `fastn/send-test-event.py`, same bytes as Docmost: `JSON.stringify`)
page.created / page.updated (page.updated has the same shape; debounced per edit session):
```json
{"id":"evt_eb1b0545cde39b75ec35570a72a6990f","event":"page.created","version":1,"occurredAt":"2026-12-24T18:34:10.000Z",
 "customer":{"id":"docmost-01a2a927-56e2-73f8-8b91-990502cad8da","name":"Acme"},
 "page":{"id":"d0c00000-0000-4000-8000-0000000000b1","slugId":"abc123","title":"Onboarding checklist",
  "url":"http://localhost:3000/s/handbook/p/onboarding-checklist-abc123",
  "space":{"id":"01a2a928-55d6-7f5c-8d6d-89d32266490e","slug":"handbook","name":"Handbook"},"parentPageId":null,
  "createdAt":"2026-12-24T09:00:00.000Z","updatedAt":"2026-12-24T18:40:00.000Z",
  "lastUpdatedBy":{"id":"7d1e2f3a-0000-4000-8000-000000000001","name":"Jane Doe"},
  "markdown":"# Onboarding checklist\n\n..."}}
```
page.deleted:
```json
{"id":"evt_b4273747a705fb58f37f73c5ac3cf5c7","event":"page.deleted","version":1,"occurredAt":"2026-12-24T18:48:00.000Z",
 "customer":{"id":"docmost-01a2a927-56e2-73f8-8b91-990502cad8da","name":"Acme"},
 "page":{"id":"d0c00000-0000-4000-8000-0000000000b1","slugId":"abc123","title":"Onboarding checklist",
  "space":{"id":"01a2a928-55d6-7f5c-8d6d-89d32266490e","slug":"handbook","name":"Handbook"},"deletedAt":"2026-12-24T18:48:00.000Z"}}
```
Headers: `content-type: application/json`, `x-api-key`, `x-end-org-id: docmost-<workspaceId>`, `webhook-id` (= body id), `webhook-timestamp`, `webhook-signature: v1,<base64>`.
Replies:
- 202 `accepted`;
- 409 `deduplicated` for a repeat id;
- 401 when the key is missing;
- 400 `x-end-org-id "…" is not a customer of this organization`.

A bad, stale or missing signature is still accepted with 202. The run then fails with "Signature check failed: …" and the delivery is dead-lettered.

## Changes from plan / notes
- #346 is titled "Implement API support for Docmost" (closed as completed Feb 2026), not literally "connect to other tools". Cite it carefully or drop it.
- #2455 "Add HMAC-signed outgoing page webhooks" is closed as **completed** (14 Oct 2026). Instructions say the OSS code has no page webhooks; it may have shipped in `ee`. Verify after cloning (search core only) before the PR says anything about it.
- Google Drive + Google Sheets connected by Hamza in the fastn dashboard (partner pool, for build testing), 24 Dec.

## Deliverables (25 Dec 2026)
- Demo video: `fastn/video/docmost-fastn-demo.mp4` (48.6 s, synthetic voice, OCR privacy check clean), copy in ~/Downloads/"Docmost x fastn demo.mp4". Code slide removed at Hamza's request.
- Google Doc: "Docmost × fastn: how it was embedded" https://docs.google.com/document/d/1U1AbCfVbfvxyHsQDaWmNM2OvL0_q3RKStoSmPigtnzQ/edit in Drive folder Hamza Khattak/Docmost (1PDbpTXhVw2QTAMwwKyV67OAMFKSzjjvl). MP4 to be dragged into the folder by Hamza (too large for the connector); then link it in the doc.
