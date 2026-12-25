export default async function (ctx) {
  const r = await fastn.connector.googleDrive.downloadFile({ fileId: ctx.input.fileId });
  const g = await fastn.connector.googleDrive.getFile({ fileId: ctx.input.fileId });
  const o = r.output; return { mimeType: g.output.mimeType, name: g.output.name, content: typeof o === "string" ? o.slice(0, 300) : JSON.stringify(o).slice(0, 400) };
}
