// CSRF: não confiar em origem arbitrária nem em X-Forwarded-Host.
// O Next.js local pode normalizar 127.0.0.1 para localhost.
export function origemFinanceira(req: Request) {
  const origem = req.headers.get("origin");
  const site = req.headers.get("sec-fetch-site");
  if (!origem || (site && site !== "same-origin")) return false;
  try {
    const a = new URL(origem), b = new URL(req.url);
    if (a.origin !== origem) return false;
    if (a.origin === b.origin) return true;
    const local = (u: URL) => ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
    return local(a) && local(b) && a.protocol === b.protocol && a.port === b.port &&
      req.headers.get("host") === a.host && a.origin === process.env.NEXT_PUBLIC_SITE_URL;
  } catch { return false; }
}
