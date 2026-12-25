// Docmost to Google Sheets: page log
// Trigger: the shared Docmost webhook ("Docmost page events"), one run per customer (docmost-<workspaceId>).
// Every page.created / page.updated / page.deleted -> one row in the customer's spreadsheet.
// Settings (customer's Configure screen): spreadsheet (link or id; empty = create "Docmost page log"), spaces.
// Values are written RAW, so a title such as "=SUM(A1)" is never run as a formula.

//@@LIB@@

const LOG_TITLE = "Docmost page log";
const HEADER = ["Time (UTC)", "Event", "Space", "Page title", "Link", "Last edited by", "Page id", "Event id"];
const EVENT_LABEL = { "page.created": "created", "page.updated": "updated", "page.deleted": "deleted" };

// Written out one by one so fastn's connector manifest (built by scanning the code) lists every action.
const SHEETS = {
  createSpreadsheet: (a) => fastn.connector.googleSheets.createSpreadsheet(a),
  getSpreadsheet: (a) => fastn.connector.googleSheets.getSpreadsheet(a),
  getValues: (a) => fastn.connector.googleSheets.getValues(a),
  appendValues: (a) => fastn.connector.googleSheets.appendValues(a),
};
function sheets() { return SHEETS; }
async function call(action, args, what) {
  let r;
  try { r = await sheets()[action](args); } catch (e) { throw new Error(`Google Sheets ${what} failed: ${e.message || e}`); }
  if (!r || r.success === false || r.error) {
    const detail = r && (r.error || (r.output && r.output.error && (r.output.error.message || r.output.error))) || "unknown error";
    throw new Error(`Google Sheets ${what} failed: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`);
  }
  return r.output || {};
}

function spreadsheetIdFrom(v) {
  const s = String(v || "").trim();
  const m = s.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]+)/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{20,}$/.test(s) ? s : "";
}
function a1(tab) { return `'${String(tab).replace(/'/g, "''")}'`; }

async function resolveSpreadsheet(settings, tenant) {
  const raw = settings.spreadsheet || settings.spreadsheetId;
  if (raw && String(raw).trim()) {
    const id = spreadsheetIdFrom(raw);
    if (!id) throw new Error("The spreadsheet in the Google Sheets settings is not a Google Sheets link or id. Paste the spreadsheet's link in Docmost's integration settings.");
    return { id, created: false, source: "settings" };
  }
  const key = `docmost-sheets:${tenant}:spreadsheet`;
  const cached = await fastn.state.get(key);
  if (cached) return { id: cached, created: false, source: "created-earlier" };
  const made = await call("createSpreadsheet", { title: LOG_TITLE }, "create spreadsheet");
  const id = made.spreadsheetId || made.id;
  if (!id) throw new Error("Google Sheets create spreadsheet failed: no spreadsheetId in the response.");
  await fastn.state.set(key, id);
  return { id, created: true, source: "created-now" };
}

async function firstTab(spreadsheetId) {
  const meta = await call("getSpreadsheet", { spreadsheetId, fields: "spreadsheetId,properties.title,sheets.properties" }, "read spreadsheet");
  const tab = meta.sheets && meta.sheets[0] && meta.sheets[0].properties && meta.sheets[0].properties.title;
  return { tab: tab || "Sheet1", title: (meta.properties && meta.properties.title) || null };
}

function rowFor(body) {
  const p = body.page || {};
  return [
    body.occurredAt || p.updatedAt || p.deletedAt || new Date().toISOString(),
    EVENT_LABEL[body.event] || body.event,
    (p.space && (p.space.name || p.space.slug)) || "",
    p.title || "Untitled",
    p.url || "",
    (p.lastUpdatedBy && p.lastUpdatedBy.name) || "",
    p.id || "",
    body.id || "",
  ].map((x) => String(x));
}

export default async function (ctx) {
  const body = ctx.input || {};
  const signature = await verifyDocmostSignature(ctx);
  const v = validateEvent(body);
  if (!v.ok) return { event: body.event || null, action: "skipped", reason: v.reason, signature };

  const settings = await loadSettings(["spreadsheet", "spreadsheetId", "spaces"]);
  if (!spaceAllowed(settings.spaces, body.page.space)) {
    return { event: body.event, action: "skipped", reason: "space not selected", space: (body.page.space && body.page.space.slug) || null, signature };
  }

  const tenant = tenantKey(ctx, body);
  const seenKey = `docmost-sheets:${tenant}:evt:${body.id}`;
  const seen = await fastn.state.get(seenKey);
  if (seen) return { ...(typeof seen === "object" ? seen.result || {} : {}), event: body.event, action: "duplicate", previousAction: "logged", eventId: body.id, signature };

  const sheet = await resolveSpreadsheet(settings, tenant);
  const { tab } = await firstTab(sheet.id);
  const head = await call("getValues", { spreadsheetId: sheet.id, range: `${a1(tab)}!A1:H1` }, "read header");
  let headerWritten = false;
  if (!head.values || !head.values.length) {
    await call("appendValues", { spreadsheetId: sheet.id, range: `${a1(tab)}!A1`, valueInputOption: "RAW", insertDataOption: "INSERT_ROWS", values: [HEADER] }, "write header");
    headerWritten = true;
  }
  const row = rowFor(body);
  const app = await call("appendValues", { spreadsheetId: sheet.id, range: `${a1(tab)}!A1`, valueInputOption: "RAW", insertDataOption: "INSERT_ROWS", values: [row] }, "append row");
  const range = app.updates && app.updates.updatedRange;
  let readBack = null;
  if (range) {
    const got = await call("getValues", { spreadsheetId: sheet.id, range }, "read back");
    readBack = (got.values && got.values[0]) || null;
  }
  const result = {
    event: body.event, action: "logged", eventId: body.id, spreadsheetId: sheet.id, spreadsheetCreated: sheet.created,
    tab, range: range || null, headerWritten, row, readBack,
    rowMatches: !!readBack && readBack.length === row.length && readBack.every((x, i) => x === row[i]),
  };
  await fastn.state.set(seenKey, { at: new Date().toISOString(), result });
  return { ...result, signature };
}
