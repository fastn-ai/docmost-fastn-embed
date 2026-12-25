I'm Hamza, an engineer at fastn (fastn.ai).

### Proposal: optional fastn integration hub (page events to Google Drive, Teams and more)

**The problem**

Self-hosted teams have asked to keep copies of their spaces in their own storage automatically (#2819), and more broadly to connect Docmost to the other tools they use (#346). Building and maintaining one integration per vendor (Drive, SharePoint, Teams, Sheets, …) is a lot of surface for the core team.

**What a PR would add**

A small, optional module in the AGPL core:

- **Settings → Integrations → More apps (fastn)**, admins only. It shows an embedded hub where a workspace admin connects their own apps (for example Google Drive or Microsoft Teams) with their own accounts.
- A server listener on page created / updated / moved-to-trash that enqueues a BullMQ job (updates are debounced, so a typing session becomes one event; bulk imports are rate-limited).
- Three versioned, plain-JSON events (`page.created`, `page.updated`, `page.deleted`), signed with HMAC-SHA256 using the Standard Webhooks headers when a secret is set.
- Tests for the controller, signing, the listener and the processor.

**Off by default.** Nothing is enqueued or sent, and the settings row doesn't appear, unless the self-hosting admin sets `FASTN_API_KEY`. No database migration.

**What data leaves Docmost, and when**

- By default: page metadata only (id, title, space, link, timestamps, last editor's display name).
- The page body as Markdown only when the instance admin sets `FASTN_SEND_PAGE_CONTENT=true`.
- Pages with page-level restrictions are never sent.
- No emails, comments or attachments.

**Scope**

It stays in the AGPL core and doesn't touch, import from or depend on anything under `ee`.

**Question**

Would you accept a PR like this? Is there anything you'd want in its structure (module location, queue, naming) or tests? I'm happy to adapt it, or to drop it if it isn't a fit for Docmost.
