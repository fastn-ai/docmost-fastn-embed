export default async function (ctx) {
  let secretOk = null;
  try { const s = await fastn.secrets.get("DOCMOST_WEBHOOK_SECRET"); secretOk = !!s && String(s).startsWith("whsec_"); } catch (e) { secretOk = "err:" + String(e.message || e).slice(0,200); }
  return { headers: ctx.headers, inputKeys: Object.keys(ctx.input || {}), input: ctx.input, env: ctx.env, endOrgId: ctx.endOrgId, externalRef: ctx.externalRef, secretOk };
}
