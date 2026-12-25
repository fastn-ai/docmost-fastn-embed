export default async function (ctx) {
  const d = fastn.connector.googleDrive;
  const out = {};
  const f = await d.createFolder({ name: "fastn-probe-test Docmost" });
  out.folder = f.output;
  const fm = await d.getFile({ fileId: f.output.id });
  out.folderMeta = fm.output;
  const up = await d.uploadFile({ name: "fastn-probe-test page.md", content: "# Hello\n\nbody \"quoted\"", mimeType: "text/markdown", parentId: f.output.id });
  out.upload = up.output;
  const u = await d.updateFile({ fileId: up.output.id, description: "docmostPageId:probe-123", appProperties: { docmostPageId: "probe-123" } });
  out.update = u.output;
  const s = await d.listFiles({ q: "appProperties has { key='docmostPageId' and value='probe-123' } and trashed=false" });
  out.searchAppProps = s.output;
  const s2 = await d.listFiles({ q: `'${f.output.id}' in parents and trashed=false` });
  out.children = s2.output;
  return out;
}
