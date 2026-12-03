import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { getSession, isManager } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";

const schema = z.object({ host: z.string().trim().min(1).max(255), port: z.coerce.number().int().min(1).max(65535), security: z.enum(["SSL", "STARTTLS", "NONE"]), username: z.string().trim().min(1).max(255), password: z.string().max(500).optional(), fromName: z.string().trim().min(1).max(120), fromAddress: z.string().email().max(255) });
function encrypt(value: string) {
  if (!process.env.SESSION_SECRET) throw new Error("SESSION_SECRET ayarlı değil.");
  const iv = randomBytes(12); const key = createHash("sha256").update(`e-erp-mail:${process.env.SESSION_SECRET}`).digest();
  const cipher = createCipheriv("aes-256-gcm", key, iv); const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `${iv.toString("base64url")}:${cipher.getAuthTag().toString("base64url")}:${data.toString("base64url")}`;
}

export async function GET() {
  try {
    const user = await getSession();
    if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
    if (!isManager(user.role)) return Response.json({ message: "E-posta ayarlarına erişim yetkiniz yok." }, { status: 403 });
    const settings = await db.tenantEmailSettings.findUnique({ where: { tenantId: user.tenantId } });
    return Response.json({ settings: settings ? { host: settings.host, port: settings.port, security: settings.security, username: settings.username, fromName: settings.fromName, fromAddress: settings.fromAddress, passwordConfigured: Boolean(settings.password) } : null });
  } catch {
    return Response.json({ message: "E-posta ayarları veritabanından okunamadı. Uygulamayı yeniden başlatıp bekleyen veritabanı güncellemelerini uygulayın." }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  try {
    const user = await getSession();
    if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
    if (!isManager(user.role)) return Response.json({ message: "E-posta ayarlarını değiştirme yetkiniz yok." }, { status: 403 });
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({ message: "SMTP alanlarını kontrol edin." }, { status: 400 });
    const existing = await db.tenantEmailSettings.findUnique({ where: { tenantId: user.tenantId }, select: { password: true } });
    if (!parsed.data.password && !existing?.password) return Response.json({ message: "SMTP parolasını girin." }, { status: 400 });
    const { password, ...data } = parsed.data;
    await db.tenantEmailSettings.upsert({ where: { tenantId: user.tenantId }, create: { tenantId: user.tenantId, ...data, password: encrypt(password!) }, update: { ...data, ...(password ? { password: encrypt(password) } : {}) } });
    return Response.json({ message: "E-posta bildirim ayarları kaydedildi." });
  } catch {
    return Response.json({ message: "E-posta ayarları kaydedilemedi. Uygulamayı yeniden başlatıp bekleyen veritabanı güncellemelerini uygulayın." }, { status: 503 });
  }
}
