// Dropdown options for the Google Drive integration's settings: where Docmost copies go.
// First option: let fastn create (or reuse) a "Docmost" folder in My Drive. Then the customer's top-level folders.
const AUTO = { label: "A \"Docmost\" folder in My Drive (created for you)", value: "__auto__" };
export default async function (ctx) {
  const input = ctx.input || {};
  const query = String(input.query || "").trim().toLowerCase();
  let folders = [];
  let pageToken;
  for (let page = 0; page < 5; page++) {
    let r;
    try {
      r = await fastn.connector.googleDrive.listFiles({
        q: "mimeType='application/vnd.google-apps.folder' and 'root' in parents and trashed=false",
        orderBy: "name", pageSize: 200, pageToken,
      });
    } catch (e) { throw new Error(`Google Drive folder list failed: ${e.message || e}`); }
    if (!r || r.success === false || r.error) throw new Error(`Google Drive folder list failed: ${JSON.stringify(r && (r.error || r.output))}`);
    const o = r.output || {};
    folders = folders.concat((o.files || []).map((f) => ({ label: f.name, value: f.id })));
    pageToken = o.nextPageToken;
    if (!pageToken) break;
  }
  let options = [AUTO].concat(folders);
  if (query) options = options.filter((o) => o.label.toLowerCase().includes(query));
  return { options, pageInfo: { hasNextPage: false, offset: 0, limit: options.length, endCursor: null, total: options.length } };
}
