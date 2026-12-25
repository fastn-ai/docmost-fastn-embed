// Docmost to Google Drive: Markdown copies of pages
// Trigger: the shared Docmost webhook ("Docmost page events"), one run per customer (docmost-<workspaceId>).
// page.created / page.updated -> create or update <root>/<Space name>/<Page title>.md
// page.deleted                -> move the copy into <root>/Archived (never deleted)
// Settings (customer's Configure screen): driveFolderId (dropdown, default: a "Docmost" folder in My Drive), spaces.
// The Drive file carries appProperties.docmostPageId, so renames and moves update the same file.

// ---- Shared Docmost event helpers (inlined into each Docmost workflow by fastn/build/build_workflows.py) ----
// Verifies Standard Webhooks signatures (HMAC-SHA256) because the fastn webhook trigger cannot.
// The sandbox has no crypto, Buffer or TextEncoder, so SHA-256, HMAC, base64 and UTF-8 are plain JS.

const DOCMOST_SECRET_NAME = "DOCMOST_WEBHOOK_SECRET";
const SIGNATURE_TOLERANCE_SECONDS = 300;
const DOCMOST_EVENTS = ["page.created", "page.updated", "page.deleted"];

function utf8Bytes(str) {
  const s = unescape(encodeURIComponent(str));
  const out = new Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function base64Encode(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2];
    const n = (a << 16) | ((b || 0) << 8) | (c || 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (b === undefined ? "=" : B64[(n >> 6) & 63]) + (c === undefined ? "=" : B64[n & 63]);
  }
  return out;
}
function base64Decode(str) {
  const clean = String(str).replace(/[^A-Za-z0-9+/]/g, "");
  const out = [];
  for (let i = 0; i < clean.length; i += 4) {
    const n = (B64.indexOf(clean[i]) << 18) | (B64.indexOf(clean[i + 1]) << 12) |
      ((clean[i + 2] ? B64.indexOf(clean[i + 2]) : 0) << 6) | (clean[i + 3] ? B64.indexOf(clean[i + 3]) : 0);
    out.push((n >> 16) & 255);
    if (clean[i + 2]) out.push((n >> 8) & 255);
    if (clean[i + 3]) out.push(n & 255);
  }
  return out;
}

const K256 = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
function sha256(bytes) {
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const msg = bytes.slice();
  const bitLen = bytes.length * 8;
  msg.push(0x80);
  while (msg.length % 64 !== 56) msg.push(0);
  const hi = Math.floor(bitLen / 0x100000000), lo = bitLen >>> 0;
  msg.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255, (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
  const w = new Array(64);
  for (let off = 0; off < msg.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = (msg[off + 4 * i] << 24) | (msg[off + 4 * i + 1] << 16) | (msg[off + 4 * i + 2] << 8) | msg[off + 4 * i + 3];
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15], y = w[i - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, k] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (k + S1 + ch + K256[i] + w[i]) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const mj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + mj) | 0;
      k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
    h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + k) | 0;
  }
  const out = [];
  for (const v of h) out.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
  return out;
}
function hmacSha256(keyBytes, msgBytes) {
  let key = keyBytes.length > 64 ? sha256(keyBytes) : keyBytes.slice();
  while (key.length < 64) key.push(0);
  const ipad = key.map((b) => b ^ 0x36), opad = key.map((b) => b ^ 0x5c);
  return sha256(opad.concat(sha256(ipad.concat(msgBytes))));
}
function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function header(headers, name) {
  const h = headers || {};
  if (h[name] !== undefined) return h[name];
  const k = Object.keys(h).find((x) => x.toLowerCase() === name);
  return k ? h[k] : undefined;
}

async function readSigningSecret() {
  try {
    const s = await fastn.secrets.get(DOCMOST_SECRET_NAME);
    return s ? String(s) : "";
  } catch (e) {
    return "";
  }
}

// Returns "verified", "unsigned" (no secret anywhere: signing is off) or throws.
// Only deliveries that came through the webhook trigger (x-fastn-trigger-id) are checked:
// direct executes and test runs are already authenticated by a fastn API key or session.
async function verifyDocmostSignature(ctx, nowSeconds) {
  const headers = ctx.headers || {};
  if (!header(headers, "x-fastn-trigger-id") && !header(headers, "webhook-signature")) return "not-a-webhook-delivery";
  const signature = header(headers, "webhook-signature");
  const id = header(headers, "webhook-id");
  const ts = header(headers, "webhook-timestamp");
  const secret = await readSigningSecret();
  if (!secret) {
    if (signature) throw new Error("Signature check failed: the delivery is signed but fastn has no " + DOCMOST_SECRET_NAME + " secret.");
    return "unsigned";
  }
  if (!signature || !id || !ts) throw new Error("Signature check failed: missing webhook-id, webhook-timestamp or webhook-signature header.");
  const now = nowSeconds || Math.floor(Date.now() / 1000);
  if (!/^\d+$/.test(String(ts)) || Math.abs(now - Number(ts)) > SIGNATURE_TOLERANCE_SECONDS) {
    throw new Error("Signature check failed: webhook-timestamp is more than 5 minutes from now.");
  }
  if (ctx.input && ctx.input.id && ctx.input.id !== id) throw new Error("Signature check failed: webhook-id does not match the event id.");
  const key = secret.startsWith("whsec_") ? base64Decode(secret.slice(6)) : utf8Bytes(secret);
  const body = JSON.stringify(ctx.input);
  const expected = base64Encode(hmacSha256(key, utf8Bytes(`${id}.${ts}.${body}`)));
  const candidates = String(signature).split(" ").map((s) => s.trim()).filter((s) => s.startsWith("v1,")).map((s) => s.slice(3));
  if (!candidates.some((c) => constantTimeEqual(c, expected))) throw new Error("Signature check failed: webhook-signature does not match.");
  return "verified";
}

// Settings saved in the customer's configuration (Configure screen of the integration).
function settingsFrom(c) {
  if (!c) return {};
  if (c.formValues && Object.keys(c.formValues).length) return c.formValues;
  const out = {};
  for (const e of (c.config && c.config.entities) || c.entities || []) {
    const v = (e.configuration && e.configuration.value) || {};
    for (const [k, x] of Object.entries(v)) out[k] = x && typeof x === "object" && "value" in x ? x.value : x;
  }
  return out;
}
async function loadSettings(keys) {
  for (const read of [() => fastn.config.getByInstallation(), () => fastn.config.getByWorkflow()]) {
    try {
      const s = settingsFrom(await read());
      if (keys.some((k) => s[k] !== undefined && s[k] !== null && s[k] !== "")) return s;
    } catch (e) { /* no configuration in this context */ }
  }
  return {};
}

// "Spaces to copy": comma or newline separated space slugs, names or ids; empty = every space.
function spaceAllowed(setting, space) {
  const wanted = String(Array.isArray(setting) ? setting.join(",") : setting || "")
    .split(/[\n,]/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!wanted.length) return true;
  const s = space || {};
  return [s.slug, s.id, s.name].filter(Boolean).some((v) => wanted.includes(String(v).toLowerCase()));
}

function validateEvent(body) {
  if (!body || typeof body !== "object") throw new Error("Invalid event: empty body.");
  if (!DOCMOST_EVENTS.includes(body.event)) return { ok: false, reason: `unsupported event ${body.event}` };
  if (body.version !== 1) return { ok: false, reason: `unsupported version ${body.version}` };
  if (!body.id) throw new Error("Invalid event: id is required.");
  if (!body.page || !body.page.id) throw new Error("Invalid event: page.id is required.");
  return { ok: true };
}

function tenantKey(ctx, body) {
  return String(ctx.endOrgId || ctx.externalRef || (body.customer && body.customer.id) || "unknown");
}
// ---- end shared helpers ----


const FOLDER_MIME = "application/vnd.google-apps.folder";
const AUTO_FOLDER = "__auto__";
const DEFAULT_ROOT_NAME = "Docmost";
const ARCHIVE_NAME = "Archived";

// Written out one by one so fastn's connector manifest (built by scanning the code) lists every action.
const DRIVE = {
  listFiles: (a) => fastn.connector.googleDrive.listFiles(a),
  getFile: (a) => fastn.connector.googleDrive.getFile(a),
  createFolder: (a) => fastn.connector.googleDrive.createFolder(a),
  moveFile: (a) => fastn.connector.googleDrive.moveFile(a),
  updateFile: (a) => fastn.connector.googleDrive.updateFile(a),
  uploadFile: (a) => fastn.connector.googleDrive.uploadFile(a),
  updateFileContent: (a) => fastn.connector.googleDrive.updateFileContent(a),
};
function drive() { return DRIVE; }

function ok(r, what) {
  if (!r || r.success === false || r.error) {
    const detail = r && (r.error || (r.output && (r.output.error && (r.output.error.message || r.output.error)))) || "unknown error";
    throw new Error(`Google Drive ${what} failed: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`);
  }
  return r.output || {};
}
async function call(action, args, what) {
  let r;
  try { r = await drive()[action](args); } catch (e) { throw new Error(`Google Drive ${what} failed: ${e.message || e}`); }
  return ok(r, what);
}

function q(v) { return String(v).replace(/\\/g, "\\\\").replace(/'/g, "\\'"); }
// Drive names: no slashes (they read as paths), no double quotes (the folder action builds JSON from the name).
function cleanName(s, fallback) {
  const t = String(s || "").replace(/[\/\\]/g, "-").replace(/"/g, "'").replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim();
  return (t || fallback).slice(0, 200);
}

async function findOne(query) {
  const out = await call("listFiles", { q: query, pageSize: 10, orderBy: "createdTime" }, "search");
  return (out.files || [])[0] || null;
}

async function createFolderIn(name, parentId, props) {
  const f = await call("createFolder", { name: cleanName(name, "Folder") }, "create folder");
  if (parentId && parentId !== "root") {
    const meta = await call("getFile", { fileId: f.id }, "read new folder");
    const from = (meta.parents || [])[0];
    if (from && from !== parentId) await call("moveFile", { fileId: f.id, newParentId: parentId, oldParentId: from }, "move new folder");
  }
  if (props) await call("updateFile", { fileId: f.id, appProperties: props }, "tag folder");
  return f.id;
}

async function usableFolder(id) {
  if (!id) return false;
  try {
    const r = await drive().getFile({ fileId: id });
    const m = r && r.output;
    return !!(r && r.success !== false && m && m.id && m.mimeType === FOLDER_MIME && !m.trashed);
  } catch (e) { return false; }
}

async function rootFolder(settings, tenant) {
  const chosen = String(settings.driveFolderId || "").trim();
  if (chosen && chosen !== AUTO_FOLDER) {
    if (!(await usableFolder(chosen))) throw new Error("The Drive folder chosen in the Google Drive settings no longer exists or is in the trash. Pick another folder in Docmost's integration settings.");
    return { id: chosen, created: false, label: "chosen folder" };
  }
  const key = `docmost-drive:${tenant}:root`;
  const cached = await fastn.state.get(key);
  if (cached && (await usableFolder(cached))) return { id: cached, created: false, label: DEFAULT_ROOT_NAME };
  const existing = await findOne(`appProperties has { key='docmostRoot' and value='1' } and mimeType='${FOLDER_MIME}' and trashed=false`);
  if (existing) { await fastn.state.set(key, existing.id); return { id: existing.id, created: false, label: DEFAULT_ROOT_NAME }; }
  const id = await createFolderIn(DEFAULT_ROOT_NAME, "root", { docmostRoot: "1" });
  await fastn.state.set(key, id);
  return { id, created: true, label: DEFAULT_ROOT_NAME };
}

async function childFolder(rootId, propKey, propValue, name) {
  const byProp = await findOne(`'${q(rootId)}' in parents and appProperties has { key='${propKey}' and value='${q(propValue)}' } and mimeType='${FOLDER_MIME}' and trashed=false`);
  if (byProp) {
    if (name && byProp.name !== cleanName(name, byProp.name)) await call("updateFile", { fileId: byProp.id, name: cleanName(name, byProp.name) }, "rename folder");
    return byProp.id;
  }
  const byName = await findOne(`'${q(rootId)}' in parents and name='${q(cleanName(name, "Folder"))}' and mimeType='${FOLDER_MIME}' and trashed=false`);
  if (byName) { await call("updateFile", { fileId: byName.id, appProperties: { [propKey]: propValue } }, "tag folder"); return byName.id; }
  return createFolderIn(name, rootId, { [propKey]: propValue });
}

function fileBody(page) {
  if (typeof page.markdown === "string" && page.markdown.length) return { content: page.markdown, hasBody: true };
  const lines = [`# ${page.title || "Untitled"}`, ""];
  if (page.url) lines.push(`- Docmost link: ${page.url}`);
  if (page.space && page.space.name) lines.push(`- Space: ${page.space.name}`);
  if (page.createdAt) lines.push(`- Created: ${page.createdAt}`);
  if (page.updatedAt) lines.push(`- Last updated: ${page.updatedAt}`);
  if (page.lastUpdatedBy && page.lastUpdatedBy.name) lines.push(`- Last edited by: ${page.lastUpdatedBy.name}`);
  lines.push("", "_Docmost sent page details only. The page text is copied when the Docmost admin sets FASTN_SEND_PAGE_CONTENT=true._", "");
  return { content: lines.join("\n"), hasBody: false };
}

async function findPageFile(pageId) {
  return findOne(`appProperties has { key='docmostPageId' and value='${q(pageId)}' } and trashed=false`);
}

export default async function (ctx) {
  const body = ctx.input || {};
  const signature = await verifyDocmostSignature(ctx);
  const v = validateEvent(body);
  if (!v.ok) return { event: body.event || null, action: "skipped", reason: v.reason, signature };

  const page = body.page;
  const settings = await loadSettings(["driveFolderId", "spaces"]);
  if (!spaceAllowed(settings.spaces, page.space)) {
    return { event: body.event, action: "skipped", reason: "space not selected", space: (page.space && page.space.slug) || null, signature };
  }

  const tenant = tenantKey(ctx, body);
  const seenKey = `docmost-drive:${tenant}:evt:${body.id}`;
  const seen = await fastn.state.get(seenKey);
  if (seen) return { ...(typeof seen === "object" ? seen.result || {} : {}), event: body.event, action: "duplicate", previousAction: seen.action || null, eventId: body.id, signature };

  const root = await rootFolder(settings, tenant);
  const existing = await findPageFile(page.id);
  let result;

  if (body.event === "page.deleted") {
    if (!existing) {
      result = { event: body.event, action: "not_found", pageId: page.id, fileId: null };
    } else {
      const archiveId = await childFolder(root.id, "docmostArchive", "1", ARCHIVE_NAME);
      const from = (existing.parents || [])[0];
      if (from === archiveId) {
        result = { event: body.event, action: "already_archived", pageId: page.id, fileId: existing.id };
      } else {
        await call("moveFile", { fileId: existing.id, newParentId: archiveId, oldParentId: from }, "archive file");
        result = { event: body.event, action: "archived", pageId: page.id, fileId: existing.id };
      }
      const back = await call("getFile", { fileId: existing.id }, "read back");
      result.readBack = { name: back.name, inArchive: (back.parents || []).includes(archiveId), trashed: !!back.trashed };
    }
  } else {
    const spaceName = (page.space && (page.space.name || page.space.slug)) || "Space";
    const spaceFolderId = await childFolder(root.id, "docmostSpaceId", (page.space && page.space.id) || spaceName, spaceName);
    const name = `${cleanName(page.title, `Untitled ${page.slugId || page.id}`)}.md`;
    const { content, hasBody } = fileBody(page);
    const props = { docmostPageId: page.id, docmostSpaceId: (page.space && page.space.id) || "" };
    let fileId, action, matchedExisting = false;
    if (existing) {
      fileId = existing.id;
      action = "updated";
      matchedExisting = true;
      await call("updateFileContent", { fileId, content, mimeType: "text/markdown" }, "update file");
      if (existing.name !== name) await call("updateFile", { fileId, name }, "rename file");
      const from = (existing.parents || [])[0];
      if (from && from !== spaceFolderId) await call("moveFile", { fileId, newParentId: spaceFolderId, oldParentId: from }, "move file");
    } else {
      const up = await call("uploadFile", { name, content, mimeType: "text/markdown", parentId: spaceFolderId }, "upload file");
      fileId = up.id;
      action = "created";
      await call("updateFile", { fileId, appProperties: props, description: `Docmost page ${page.id}${page.url ? " - " + page.url : ""}` }, "tag file");
    }
    const back = await call("getFile", { fileId }, "read back");
    result = {
      event: body.event, action, matchedExisting, pageId: page.id, fileId, fileName: back.name,
      folder: `${root.label}/${cleanName(spaceName, "Space")}`, rootCreated: root.created,
      hasBody, contentLength: content.length,
      readBack: { name: back.name, inSpaceFolder: (back.parents || []).includes(spaceFolderId), trashed: !!back.trashed, webViewLink: back.webViewLink || null },
    };
  }

  result.eventId = body.id;
  await fastn.state.set(seenKey, { at: new Date().toISOString(), action: result.action, result });
  result.signature = signature;
  return result;
}
