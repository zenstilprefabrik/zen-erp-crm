const attempts = new Map<string, { count: number; resetAt: number }>();

export function originAllowed(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const parsedOrigin = new URL(origin);
    if (parsedOrigin.protocol !== "https:" && parsedOrigin.protocol !== "http:") return false;

    const requestHosts = [
      request.headers.get("host"),
      request.headers.get("x-forwarded-host"),
    ].filter((value): value is string => Boolean(value));

    const publicAppUrl = process.env.PUBLIC_APP_URL;
    if (publicAppUrl) requestHosts.push(new URL(publicAppUrl).host);

    return requestHosts.some((host) => host.toLowerCase() === parsedOrigin.host.toLowerCase());
  } catch { return false; }
}

export function limitLogin(request: Request, email: string) {
  const address = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const key = `${address}:${email.toLowerCase()}`;
  const now = Date.now();
  const prior = attempts.get(key);
  if (!prior || prior.resetAt < now) { attempts.set(key, { count: 1, resetAt: now + 15 * 60_000 }); return true; }
  prior.count += 1;
  if (attempts.size > 5000) for (const [entry, value] of attempts) if (value.resetAt < now) attempts.delete(entry);
  return prior.count <= 8;
}
