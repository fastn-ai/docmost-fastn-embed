// Docmost to Google Drive: Markdown copies of pages
// Trigger: the shared Docmost webhook ("Docmost page events"), one run per customer (docmost-<workspaceId>).
// page.created / page.updated -> create or update <root>/<Space name>/<Page title>.md
// page.deleted                -> move the copy into <root>/Archived (never deleted)
// Settings (customer's Configure screen): driveFolderId (dropdown, default: a "Docmost" folder in My Drive), spaces.
// The Drive file carries appProperties.docmostPageId, so renames and moves update the same file.

//@@LIB@@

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
