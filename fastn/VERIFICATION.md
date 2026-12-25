# Verification Report: Docmost page events to Google Drive and Google Sheets

**Verdict: PASS WITH BLOCKERS.** Real Docmost page events from the Acme workspace now:
- land in Acme's Google Drive as Markdown (`Docmost/Handbook/Expense policy.md`);
- append a row to Acme's "Docmost page log" sheet.

Every attached test case passes, and signed deliveries are verified. The open items are listed under Blockers.

**Environment:** fastn `test` (workspace `personal_9c9048ed9a7147457a48`). **Verified:** 24 Dec 2026, 18:30–18:50 UTC.
**Workflows:** 3. **Triggers:** 1 shared webhook. **Widgets:** 2. **Hub branding:** `eic_20c25f136c5e`.

## What's running

| Surface | Status | Evidence |
|---|---|---|
| Webhook trigger "Docmost page events" `f674077c-…` | PASS | Readback: ACTIVE, `API_KEY`, 2 routes (tenantResolver header `x-end-org-id`), dedup on `id`. Stats: Drive and Sheets routes each processed 8, missing 0. The 3 dead letters per route are the 3 deliberate signature rejections. |
| Real Docmost → Drive, Acme `docmost-01a2a927-…` | PASS | `exec_f7f348ae2be6` page.created: `created` "Expense policy.md" in `Docmost/Handbook`, `signature: verified`, `hasBody: true`. `exec_8292d8fcf28f` page.updated: `updated`, `matchedExisting: true` (same file `17jWC9VoRiogYXAMh4lJS9bqbNYcWv9ua`). |
| Real Docmost → Sheets, Acme | PASS | `exec_a7f4b430d266` page.created: `logged`, created spreadsheet "Docmost page log" `1AYDlSEw_…`. `exec_b278a650b3e7` page.updated: `logged` in the same spreadsheet. |
| Signed curl delivery (same signing as Docmost), self-install | PASS | `evt_eb1b0545…` → Drive `exec_5b2ec7adc464` (created, verified, 3.5 s) and Sheets `exec_f9c528a0a03c` (logged, read-back row equal, 1.7 s) |
| Duplicate delivery | PASS | Same `id` again → `409 {"status":"deduplicated"}`, no run |
| Bad signature | PASS (rejected) | `exec_29825058dfb2` / `exec_5e518d93d0c8` failed: "webhook-signature does not match" |
| Stale timestamp (−10 min) | PASS (rejected) | `exec_175db2f915cf` / `exec_5c8ff47ff83e` failed: "webhook-timestamp is more than 5 minutes from now" |
| Unsigned delivery while a secret is set | PASS (rejected) | `exec_23c8cc81b488` / `exec_6abb11863474` failed: "missing webhook-id, webhook-timestamp or webhook-signature header" |
| No API key | PASS (rejected) | `401 UNAUTHORIZED` |
| Unknown customer | PASS (rejected) | `400 x-end-org-id "docmost-does-not-exist" is not a customer of this organization` |
| Space not selected (spaces = handbook, event in "engineering") | PASS | `exec_235ab10cbc1d` / `exec_355cc0a69445`: `skipped`, reason "space not selected" |
| Rename + no markdown | PASS | `exec_98b1fa1acd8f`: `updated`, `matchedExisting: true`, renamed to "… (renamed).md", `hasBody: false` (title, link, timestamps only). Sheets row `exec_bc7996c4a7d6`. |
| page.deleted → Archived | PASS | `exec_4b04dc8876a9`: `archived`, read back `inArchive: true`, `trashed: false`. Sheets row "deleted" `exec_e169b466ae4a`. |
| Config liveness | PASS | Self-install Drive setting `spaces` changed from `handbook` to `engineering`; the next Handbook event was `skipped` ("space not selected", `exec_48650daa84d9`); setting restored to `handbook`. |
| Widget "Google Drive" `wgt_37b73d75ecb9` | PASS | Readback: active, enabled, 1 connector, workflow `wf_37b2779069ab` v8. Config template `cfg_c2c663813d1b` is linked. Its folder dropdown is served by `wf_fb74e9c62ef3` (`getConfigFieldOptions` returns 11 options, `__auto__` first). |
| Widget "Google Sheets" `wgt_a6da192e1f00` | PASS | Readback: active, enabled, 1 connector, workflow `wf_061793911b64` v7, config template `cfg_6b6b9aa1b34c` linked |
| Acme setups | PASS | `inst_62df894ea857` (Drive) and `inst_00a310090cb9` (Sheets), both active, created from the hub at 18:39–18:40. Settings were not saved, so the defaults apply: all spaces, auto "Docmost" folder, new spreadsheet. |
| Publish | PASS | Drive v8 `wv_a8ada74a927d`, Sheets v7 `wv_f9248e00bdaf`, options v6 `wv_27622753e1a5`. All three are `MULTI_TENANT`. |

## Data parity: Docmost → Drive / Sheets
- **Content:** Acme's "Expense policy.md" read back from Drive with the Google Drive reader holds the page's Markdown: headings, "What is covered" list, "How to claim" steps.
- **Identity:** the file is found by `appProperties.docmostPageId`. An update and a rename changed the same file id, with no second file.
- **Idempotency:** a duplicate delivery was stopped at the trigger (409). Replaying the same event id inside the flow returns `duplicate` with no write (D05, S06).
- **Sheets rows:**
  - every live row read back equals the row written (`rowMatches: true`: time, event, space, title, link, editor, page id, event id);
  - the formula-looking title `=SUM(1,2) …` is stored as text (S07).

## Test suite
- Test-case draft `tcr_823dd474a8f8` with 42 cases; Hamza pre-approved the gates.
- The cases are attached to each workflow and replayed with `fastn/build/run_suite.py` against the published versions. Results were saved with `saveWorkflowValidation`, all `verified: true`.

| Workflow | Cases | Live | Mock | Result | Validation |
|---|---|---|---|---|---|
| `docmost-drive-page-copies` | 18 (D01–D18) | 12 | 6 | 18/18 pass | `wv_a8ada74a927d`, 18:38:45 |
| `docmost-sheets-page-log` | 14 (S01–S14) | 10 | 4 | 14/14 pass | `wv_f9248e00bdaf`, 18:41:34 |
| `docmost-drive-folder-options` | 10 (O01–O10) | 3 | 7 | 10/10 pass | `wv_27622753e1a5`, 18:38:41 |

Covered by the cases:
- create, update the same file, rename, duplicate event, no-markdown file, delete → Archived (not trashed), delete of an uncopied page;
- spaces filter, unsupported event or version, missing id / page.id;
- stale, wrong or mismatched signatures;
- Drive search or upload failing, Sheets append or spreadsheet read failing (mock error stubs);
- formula injection;
- folder dropdown.

## Failures
None open. Fixed during the build:
- an empty connector manifest: dynamic calls → literal calls (ISSUES #5);
- an options-flow error that did not name Google Drive;
- replay-unsafe pass conditions on live cases;
- 429 instant-concurrency limits during suite runs (the runner retries).

## Blockers: needs you
- [ ] Approve test-case draft `tcr_823dd474a8f8` in the fastn dashboard if you want the cases marked "reviewed". They are attached and passing either way.
- [ ] Rotate the live fastn API key after the demo; it was pasted in chat earlier (PLAN.md).
- [ ] Before any Live deploy: create `DOCMOST_WEBHOOK_SECRET` for the `live` environment too. The live key could only write it for `test` (ISSUES #4).
- [ ] Optional: confirm in the real hub that GitLab and Asana are hidden (ISSUES #8).

## Coverage
- Test cases: 42/42 passed (25 live, 17 mock).
- Trigger: 1/1 verified with real Docmost and curl deliveries.
- Widgets: 2/2 OK. Config liveness: OK.
- Intent: OK. The code matches the brief:
  - Drive gets `<Space>/<Title>.md`, renames update the same file, and deletes move the copy to Archived;
  - Sheets gets one row per event with time, event, space, title, link and editor (plus page id and event id);
  - spaces filter, dedup and signature check are in both flows;
  - no emails are sent.

## Cleanup
- Probe files trashed (not deleted): "fastn-probe-test …" `.md` copies and two early probe folders.
- The partner self-install test spreadsheet was renamed "fastn test - Docmost page log (self-install)" (`1ZO9Mbk2…`). It still holds probe rows, on purpose, as test evidence.
- Kept for testing:
  - self-installs `inst_f7f716d89ad6` and `inst_1839a83c80b8`, plus the `Docmost/Handbook` and `Archived` folders in Hamza's partner Drive;
  - the unused test customer `docmost-test-acme`.
- The temporary echo workflow `wf_8fa6395a0217` was deleted.

## Next steps
Nothing else is needed for the demo. Creating, editing or trashing a page in Docmost reaches Drive and Sheets within about 2 s of Docmost's debounced send.

## End to end through the real Docmost UI (24 Dec 2026, customer docmost-01a2a927-56e2-73f8-8b91-990502cad8da)

Hamza connected Google Drive and Google Sheets in Docmost's hub (Settings → Integrations → More apps) as Acme's admin. Then:

| Step (Docmost) | Docmost queue job | fastn executions | Result |
|---|---|---|---|
| Create "Expense policy" in Handbook (18:40:55Z) | `fastn-page-created` | Drive `exec_f7f348ae2be6`, Sheets `exec_a7f4b430d266` (18:40:59Z, ~4 s) | `Docmost/Handbook/Expense policy.md` created (415 bytes Markdown); log row 2 |
| Type an edit in the editor over ~6 s | one `fastn-page-updated` (debounced, 10 s demo delay) | Drive `exec_8292d8fcf28f`, Sheets `exec_b278a650b3e7` (18:42:48Z) | same Drive file updated (`matchedExisting: true`, 464 bytes); log row 3. Exactly one update for the edit session |
| Edit the restricted page "Security incident runbook" | `fastn-page-updated` completed | none (0 executions after 18:43:30Z on both flows) | restricted page never sent |
| Move "Expense policy" to trash (18:43:56Z) | `fastn-page-deleted` | Drive `exec_2b1f950dcccc` (18:43:59Z) | file moved to `Archived` (`inArchive: true, trashed: false`), `signature: verified`; log row 4 |

Host-side checks against real fastn: token endpoint 200 + `Cache-Control: no-store` for the admin, 403 for member Sam Lee, 401 signed out; embed token minted with `createIfMissing` created the customer on first open.

Note: executions `exec_48650daa84d9` / `exec_3510780dca69` (18:41:49Z, `page.created`) were the fastn-side agent's replay tests, not Docmost deliveries (Docmost's queue shows only the jobs above).
