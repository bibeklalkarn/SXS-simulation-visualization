import { ALLOWED_REDIRECT_HOSTS, FILE_RE, REC_RE, caltechFileUrl } from "@/lib/sxs/files";

/**
 * Resolves a CaltechDATA file link to the short-lived signed object-store URL it redirects to.
 * CaltechDATA's own response carries no CORS headers, but the object store does, so the browser can
 * download the (multi-MB) file directly and this function only handles a tiny redirect lookup.
 * Inputs are strictly validated and the redirect target is host-allowlisted (no open proxy / SSRF).
 */
export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams;
  const rec = sp.get("rec") ?? "", file = sp.get("file") ?? "";
  if (!REC_RE.test(rec) || !FILE_RE.test(file)) return Response.json({ error: "bad request" }, { status: 400 });
  let res: Response;
  try {
    res = await fetch(caltechFileUrl(rec, file), { redirect: "manual", signal: AbortSignal.timeout(10_000) });
  } catch {
    return Response.json({ error: "upstream unreachable" }, { status: 502 });
  }
  const loc = res.headers.get("location");
  if (res.status === 404) return Response.json({ error: "not found" }, { status: 404 });
  if (res.status < 300 || res.status >= 400 || !loc) return Response.json({ error: "unexpected upstream response" }, { status: 502 });
  let u: URL;
  try { u = new URL(loc); } catch { return Response.json({ error: "bad redirect" }, { status: 502 }); }
  if (u.protocol !== "https:" || !ALLOWED_REDIRECT_HOSTS.some((re) => re.test(u.hostname))) {
    return Response.json({ error: "redirect target not allowed" }, { status: 502 });
  }
  return Response.json({ url: u.toString() }, { headers: { "Cache-Control": "no-store" } });
}
