import { compare } from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { createAccessToken } from "@/lib/auth";
import { limitLogin, originAllowed } from "@/lib/http-security";

const schema = z.object({ tenantSlug: z.string().trim().min(2).max(80), email: z.email(), password: z.string().min(1).max(100) });

export async function POST(request: Request) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "E-posta veya parola hatalı." }, { status: 400 });
  if (!limitLogin(request, parsed.data.email)) return Response.json({ message: "Çok fazla giriş denemesi yapıldı. 15 dakika sonra tekrar deneyin." }, { status: 429 });
  const user = await db.user.findFirst({ where: { email: parsed.data.email.toLowerCase(), active: true, tenant: { is: { active: true, slug: parsed.data.tenantSlug.toLowerCase() } } }, select: { id: true, tenantId: true, role: true, name: true, email: true, passwordHash: true } });
  if (!user || !(await compare(parsed.data.password, user.passwordHash))) return Response.json({ message: "E-posta veya parola hatalı." }, { status: 401 });
  const { passwordHash: _secret, ...sessionUser } = user;
  const accessToken = await createAccessToken(sessionUser);
  return Response.json({ accessToken, expiresInSeconds: 43200, user: sessionUser });
}
