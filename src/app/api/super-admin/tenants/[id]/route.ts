import { hash } from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { getSuperAdminSession } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";
import { allTenantModules, type TenantModule } from "@/lib/modules";

const schema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  active: z.boolean(),
  modules: z.array(z.enum([...allTenantModules] as [TenantModule, ...TenantModule[]])),
  adminName: z.string().trim().min(2).max(100),
  adminEmail: z.email(),
  adminPassword: z.union([z.literal(""), z.string().min(12).max(100)]).optional(),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const admin = await getSuperAdminSession();
  if (!admin) return Response.json({ message: "Super Admin oturumu gerekiyor." }, { status: 401 });
  const { id } = await context.params;
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return Response.json({ message: "Firma, modül veya yönetici bilgilerini kontrol edin. Yeni parola en az 12 karakter olmalıdır." }, { status: 400 });
  const { name, slug, active, modules, adminName, adminEmail, adminPassword } = parsed.data;
  const email = adminEmail.trim().toLowerCase();
  try {
    const existingAdmin = await db.user.findFirst({ where: { tenantId: id, role: "ADMIN" }, orderBy: { createdAt: "asc" } });
    if (!existingAdmin && !adminPassword) return Response.json({ message: "İlk yönetici hesabı için yeni parola girin." }, { status: 400 });
    await db.$transaction(async (tx) => {
      await tx.tenant.update({ where: { id }, data: { name, slug, active, enabledModules: JSON.stringify(modules) } });
      if (existingAdmin) {
        await tx.user.update({ where: { id: existingAdmin.id }, data: { name: adminName, email, ...(adminPassword ? { passwordHash: await hash(adminPassword, 12) } : {}) } });
      } else {
        await tx.user.create({ data: { tenantId: id, name: adminName, email, passwordHash: await hash(adminPassword!, 12), role: "ADMIN" } });
      }
    });
    return Response.json({ ok: true });
  } catch {
    const exists = await db.tenant.findUnique({ where: { id }, select: { id: true } });
    if (!exists) return Response.json({ message: "Firma bulunamadı." }, { status: 404 });
    return Response.json({ message: "Firma adresi veya yönetici e-postası başka bir kayıtta kullanılıyor olabilir." }, { status: 409 });
  }
}
