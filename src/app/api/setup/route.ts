import { hash } from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { createSession } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";
import { allTenantModules } from "@/lib/modules";

export async function GET() {
  const count = await db.tenant.count();
  return Response.json({ needsSetup: count === 0 });
}

const setupSchema = z.object({
  company: z.string().trim().min(2).max(120),
  name: z.string().trim().min(2).max(100),
  email: z.email(),
  password: z.string().min(12).max(100),
});

export async function POST(request: Request) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı. Sayfayı yenileyip tekrar deneyin." }, { status: 403 });
  const body = setupSchema.safeParse(await request.json());
  if (!body.success) return Response.json({ message: "Bilgileri kontrol edin. Parola en az 12 karakter olmalıdır." }, { status: 400 });
  if (await db.tenant.count()) return Response.json({ message: "İlk kurulum daha önce tamamlanmış." }, { status: 409 });
  const { company, name, email, password } = body.data;
  const slug = `${company.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}-${crypto.randomUUID().slice(0, 6)}`;
  const user = await db.tenant.create({
    data: { name: company, slug, enabledModules: JSON.stringify(allTenantModules), users: { create: { name, email: email.toLowerCase(), passwordHash: await hash(password, 12), role: "ADMIN" } } },
    select: { id: true, users: { select: { id: true, tenantId: true, role: true, name: true, email: true }, take: 1 } },
  });
  const admin = user.users[0];
  await createSession(admin);
  return Response.json({ ok: true }, { status: 201 });
}
