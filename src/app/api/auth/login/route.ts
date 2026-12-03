import { compare } from "bcryptjs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { createSession } from "@/lib/auth";
import { limitLogin, originAllowed } from "@/lib/http-security";

const schema = z.object({ email: z.email(), password: z.string().min(1).max(100), rememberMe: z.preprocess((value) => value === true || value === "true" || value === "on", z.boolean()).optional().default(false) });

function redirectToPublicApp(request: Request, path: string) {
  const publicUrl = process.env.PUBLIC_APP_URL;
  if (publicUrl) return NextResponse.redirect(new URL(path, publicUrl), 303);

  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host");
  const forwardedProtocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const protocol = forwardedProtocol || new URL(request.url).protocol.replace(":", "");
  const baseUrl = host ? `${protocol}://${host}` : request.url;
  return NextResponse.redirect(new URL(path, baseUrl), 303);
}

function failure(request: Request, code: string, status: number, formSubmit: boolean) {
  if (formSubmit) return redirectToPublicApp(request, `/login?error=${code}`);
  return Response.json({ message: code }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const formSubmit = request.headers.get("content-type")?.includes("application/x-www-form-urlencoded") || request.headers.get("content-type")?.includes("multipart/form-data") || false;
  try {
    if (!originAllowed(request)) return failure(request, formSubmit ? "request" : "İstek doğrulanamadı. Sayfayı yenileyip tekrar deneyin.", 403, formSubmit);
    const input = formSubmit ? Object.fromEntries((await request.formData()).entries()) : await request.json();
    const parsed = schema.safeParse(input);
    if (!parsed.success) return failure(request, formSubmit ? "invalid" : "E-posta veya parola hatalı.", 400, formSubmit);
    if (!limitLogin(request, parsed.data.email)) return failure(request, formSubmit ? "limit" : "Çok fazla giriş denemesi yapıldı. 15 dakika sonra tekrar deneyin.", 429, formSubmit);
    const user = await db.user.findFirst({ where: { email: parsed.data.email.toLowerCase(), active: true, tenant: { is: { active: true } } }, select: { id: true, tenantId: true, role: true, name: true, email: true, passwordHash: true } });
    if (!user || !(await compare(parsed.data.password, user.passwordHash))) return failure(request, formSubmit ? "invalid" : "E-posta veya parola hatalı.", 401, formSubmit);
    const { passwordHash: _secret, ...sessionUser } = user;
    const response = formSubmit
      ? redirectToPublicApp(request, "/")
      : NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
    response.headers.set("Cache-Control", "no-store");
    await createSession(sessionUser, response, parsed.data.rememberMe);
    return response;
  } catch (error) {
    console.error("Login request failed", error);
    if (formSubmit) return failure(request, "server", 500, true);
    return Response.json({ message: "Sunucuda giriş hatası oluştu. Lütfen biraz sonra tekrar deneyin." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
