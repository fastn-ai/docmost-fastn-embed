# Docmost × fastn: issues log

Part 1 is fastn and Part 2 is everything else. Issue numbers never change.

## Part 1: fastn

| # | Severity | Area | Step | Summary | Status |
|---|---|---|---|---|---|
| 1 | Medium | MCP / tooling | Setup | The `fastn-connector` and `fastn-workflow` plugin MCP servers fail to connect (`CLIENT_HTTP_UNEXPECTED_CONTENT` dialing dev.gcp.fastn.ai), the same as on Horilla | Worked around (claude.ai Fastn connector + REST) |
| 2 | High | Webhook trigger | Phase 4 | The webhook trigger cannot verify Standard Webhooks signatures: it only offers `API_KEY` or `NONE` auth, and `additionalConfig` only has `uniquePayloadFieldPath` / `handshakeParam` | Worked around (verified in each workflow) |
| 3 | Medium | Sandbox | Phase 4 | The sandbox has no `crypto`, `Buffer` or `TextEncoder`, so HMAC-SHA256 and base64 have to be written in plain JS | Worked around |
| 4 | Low | Secrets / API keys | Phase 4 | With the live API key, `POST /api/v1/secrets` without `environment` returns `403 ENV_NOT_PERMITTED` ("key is for the live environment, but this request targets every environment"), yet `environment: "test"` is accepted | Worked around |
| 5 | Medium | Workflow manifest | Phase 4 | The connector manifest is built only by scanning the code for literal `fastn.connector.<slug>.<action>(` calls. A helper call (`drive()[action](args)`) gives an empty manifest, and the `connectorManifest` field sent on create/PUT is ignored. Then `PATCH …/manifest/googleDrive` returns 404 `Connector "googleDrive" not found in manifest` | Worked around |
| 6 | Medium | Google Drive connector | Phase 4 | `createFolder` takes only `name` (no parent) and builds its JSON body by string interpolation, so a `"` in the name would break it. `uploadFile` cannot set `appProperties` | Worked around |
| 7 | Low | Connections | Phase 0 | The Drive and Sheets connections Hamza made in the partner pool are production (`sandbox: null`), not sandbox. All testing uses them, as Hamza asked | Accepted |
| 8 | Medium | Widgets / hub | Phase 4 | The onboarding-created GitLab and Asana widgets were active and showed in Docmost's hub. With `allowedEndOrgIds: []` (documented as hidden), `listWidgets { endOrgId }` still returns them, so I also set `enabled: false`. `listWidgets { endOrgId }` still returns them after that too | Worked around (to be confirmed in the real hub) |
| 9 | Medium | Installations | Testing | `createInstallation` for a customer refuses the partner's pool connections (`connection … does not belong to this org`), so a customer cannot be tested without someone doing OAuth as that customer | Worked around (self-install on the partner org) |
| 10 | Low | Test cases | Testing | `createWorkflow` with `testCaseDraftId` of an unapproved draft returns 400 ("has not been approved"). The cases were attached without the draft link, so they show as not reviewed | Open (Hamza can approve `tcr_823dd474a8f8`) |
| 11 | Low | Mocks | Testing | Community connectors have no mock stubs, and `mockScenarios` names such as `unauthorized` / `server_error` silently fall back to a synthesized success. Only `success`, `empty`, `not_found`, `error` and `rate_limited` exist | Worked around (stubs added) |
| 12 | Low | Workflow test API | Testing | One `POST /api/v1/workflows/test` call returned no HTTP response at all (curl `000`); the identical retry worked | Open (transient) |
| 13 | Low | Validation API | Testing | `POST /api/v1/workflows/{id}/validation` returns 404, so results are saved with the MCP `saveWorkflowValidation` tool instead (one of the three calls timed out but was saved) | Worked around |
| 14 | Medium | Secrets / tests | Testing | `fastn.secrets.get("DOCMOST_WEBHOOK_SECRET")` returns nothing in `testSavedWorkflow` runs (live or mock, with an installation and `x-org-id`), but it works in real trigger deliveries and in `runWorkflowCode`. So the accept path of the signature check cannot be covered by an attached case | Worked around |
| 15 | Low | Workflow contracts | Testing | A passing `testSavedWorkflow` re-derives `headersSchema` from the test headers (`x-org-id`, `x-installation-id`) and, for the options flow, replaced the declared schema | Open |

### 2. No signature verification on the webhook trigger
- `createWebhookTrigger` / `updateWebhookTrigger` only take `authMethod: API_KEY | NONE`. There is no shared-secret or HMAC option, and `additionalConfig` documents only `uniquePayloadFieldPath` and `handshakeParam`.
- **Workaround:** each workflow starts with `verifyDocmostSignature` (`fastn/workflows/lib/docmost-event.js`). The check runs only for deliveries that came through the trigger (`x-fastn-trigger-id` set by fastn) or that carry a `webhook-signature`. It:
  - reads the secret `DOCMOST_WEBHOOK_SECRET` (fastn secret, env `test`), accepting `whsec_<base64>` or a raw secret;
  - rejects a delivery when any of the three `webhook-*` headers is missing;
  - rejects a `webhook-timestamp` more than 300 s from now;
  - rejects a `webhook-id` different from the body `id`;
  - recomputes the HMAC over `id.timestamp.JSON.stringify(body)` and compares in constant time, accepting any `v1,` entry.
- If neither fastn nor the delivery has a secret, the run continues as `unsigned`.
- fastn forwards `webhook-id`, `webhook-timestamp` and `webhook-signature` to `ctx.headers` unchanged (checked with a temporary echo workflow, `exec_bbc19690edc7`). `ctx.input` is the parsed body, and re-serialising it gives the same bytes Docmost signed, because both sides use `JSON.stringify`.
- The secret was generated by script into `docmost/.env` (`FASTN_WEBHOOK_SECRET`, `whsec_` + 32 random bytes) and stored in fastn by the same script. It was never printed.

### 3. No crypto in the sandbox
- SHA-256, HMAC, base64 and UTF-8 are plain JS in `lib/docmost-event.js`. They were tested against Node's `crypto`: `abc`, 100 KB and Unicode bodies, plus valid, bad, stale and missing signatures. A 200 KB body takes about 11 ms locally.

### 4. Live key and secrets
- `POST /api/v1/secrets {name, value}` → `403 {"error":"This API key (or a token minted with it) is for the \"live\" environment, but this request targets every environment. Name the \"live\" environment, or use a dashboard session.","code":"ENV_NOT_PERMITTED"}`.
- Retrying with `environment: "test"` → `201 sec_64f336a6925d`. The wording suggests only `live` would work, but `test` did.
- **Follow-up:** before Live, the secret also needs to exist for `live`.

### 5. Manifest only from literal calls
- Both flows first called actions through a helper, which left `connectorManifest: []`. `PATCH /api/v1/workflows/{id}/manifest/googleDrive {scope: MULTI_TENANT}` → `404 {"error":"Connector \"googleDrive\" not found in manifest","knownSlugs":[]}`. Sending `connectorManifest` on PUT was ignored.
- **Workaround:** a small table of literal calls (`listFiles: (a) => fastn.connector.googleDrive.listFiles(a)`, …), so the scanner finds every action. After that the manifest is `MULTI_TENANT` for both flows.

### 6. Drive connector gaps
- `createFolder`'s body is `{"name": "{{input.name}}", "mimeType": "…folder"}`. It has no `parents`, and a quote in the name would give invalid JSON.
  - **Workaround:** create the folder, read its parent with `getFile`, then `moveFile` it into place. Folder and file names have `"` replaced by `'` and slashes by `-`.
- `uploadFile` has no `appProperties`, but `updateFile` (`bodyType: json`, no template) passes extra fields through. `updateFile {fileId, appProperties: {docmostPageId}}` works, and `listFiles q="appProperties has { key='docmostPageId' and value='…' }"` finds the file. That is the page → file mapping, and it survives a loss of fastn state.

### 8. GitLab and Asana widgets in the Docmost hub
- They were made by onboarding (`wgt_de57dacfe476`, `wgt_461d94617c0e`; picks GitLab + Asana) and were `active`.
- Set `allowedEndOrgIds: []` and `enabled: false`, without deleting them. `listWidgets {endOrgId: docmost-01a2…}` still lists them, so it is not certain the hub hides them. To undo: `enabled: true`, `allowedEndOrgIds: null`.

### 9. Testing a customer without its own OAuth
- `POST /api/v1/installations {org_id: "docmost-test-acme", connections: {googleDrive: "<partner pool connection>"}}` → `400 connection ucl:personal_…:default:771f…:8539… does not belong to this org`.
- **Workaround (multi-tenancy.md §8):** self-installs on the partner org: `inst_f7f716d89ad6` (Drive) and `inst_1839a83c80b8` (Sheets), with settings `spaces=handbook`. Real webhook deliveries are sent with `x-end-org-id: personal_9c9048ed9a7147457a48`.
- The real Acme customer (`docmost-01a2a927-…`) needs its own Drive/Sheets connection, made by connecting in Docmost's hub.

### 11. Mock scenarios
- `listMockStubs googleDrive.listFiles` → `[]`, so `mockScenarios {"googleDrive.listFiles":"unauthorized"}` returned a synthesized success. Error stubs were added with `createMockStub`:
  - Drive `listFiles` error/empty;
  - Drive `uploadFile` error;
  - Sheets `appendValues` error;
  - Sheets `getSpreadsheet` not_found.

### 14. Secret not visible in saved-workflow test runs
- In a real delivery (`exec_5b2ec7adc464`) the signature is `verified`, and the echo probe read the secret fine. Through `POST /api/v1/workflows/{id}/test` the same code reaches "the delivery is signed but fastn has no DOCMOST_WEBHOOK_SECRET secret.". The secret is env `test`, so test runs may resolve a different environment.
- **Workaround:**
  - The attached signature cases (D15, D16, S11, S12) assert only that a bad, stale or mismatched delivery fails.
  - Verified (accepted), bad, stale and unsigned deliveries are proven with real webhook deliveries; see VERIFICATION.md.

## Part 2: not fastn

| # | Severity | Area | Step | Summary | Status |
|---|---|---|---|---|---|
| 1 | Low | Test tooling | Phase 4 | `webhooks.fastn.dev` (Cloudflare) answers `403 error code: 1010` to Python's default `urllib` user agent | Worked around (`user-agent: node`, like Docmost's fetch) |

### 1. Cloudflare 1010
- `send-test-event.py` first got `403 error code: 1010` (browser signature ban). Setting the `user-agent` header fixed it. Docmost's Node `fetch` is not affected.
