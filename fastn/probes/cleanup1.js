export default async function () {
  const out = [];
  for (const id of ["1J3aEcZoq0BzEedE3omhX7upBg22sfpKB", "1FH0gYnJcC7J1EB9RH1nwf0JvnUfUTpvX"]) {
    const r = await fastn.connector.googleDrive.updateFile({ fileId: id, trashed: true });
    out.push({ id, trashed: r.output && r.output.trashed });
  }
  return out;
}
