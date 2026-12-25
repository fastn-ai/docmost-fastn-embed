export default async function (ctx) {
  const d = fastn.connector.googleDrive;
  const s = await d.listFiles({ q: "appProperties has { key='docmostPageId' and value='probe-123' } and trashed=false" });
  const g = await d.getFile({ fileId: s.output.files[0] && s.output.files[0].id });
  return { found: s.output.files.map(f=>({id:f.id,name:f.name,parents:f.parents})), meta: { name: g.output.name, description: g.output.description, appProperties: g.output.appProperties } };
}
