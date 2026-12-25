export default async function () {
  const d = fastn.connector.googleDrive;
  const r = await d.listFiles({ q: "name contains 'fastn-probe-test' and trashed=false", pageSize: 100 });
  const out = [];
  for (const f of (r.output.files || [])) {
    const u = await d.updateFile({ fileId: f.id, trashed: true });
    out.push({ name: f.name, trashed: u.output && u.output.trashed });
  }
  const s = await d.updateFile({ fileId: "1ZO9Mbk2XLwJQ1cIIUfKQKoxLAweKDA37tQfbejsVS2E", name: "fastn test - Docmost page log (self-install)" });
  return { trashed: out, sheetRenamed: s.output && s.output.name };
}
