const attempts = new Map<string, { count: number; resetAt: number }>();

export function originAllowed(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).host === request.headers.get("host"); } catch { return false; }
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
