import { hash } from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";
import { allTenantModules, parseUserModules, type TenantModule } from "@/lib/modules";

const moduleSchema = z.array(z.enum([...allTenantModules] as [TenantModule, ...TenantModule[]]));
const schema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.email(),
  password: z.string().min(12).max(100),
  role: z.enum(["MANAGER", "SALES", "ACCOUNTING", "TECHNICAL_OFFICE", "COSTING", "PURCHASING", "PRODUCTION", "PRODUCTION_PREFABRIC", "PRODUCTION_CONTAINER", "QUALITY", "ASSEMBLY", "SHIPPING", "SITE_CHIEF", "PRODUCTION_WORKER", "DEPARTMENT_MANAGER", "OTHER"]).default("SALES"),
  modules: moduleSchema.optional(),
});

export async function GET() {
  const user = await getModuleSession("settings");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  if (!isManager(user.role)) return Response.json({ message: "Personel yönetimi yetkiniz yok." }, { status: 403 });
  const users = await db.user.findMany({
    where: { tenantId: user.tenantId },
    select: { id: true, name: true, email: true, role: true, active: true, createdAt: true, enabledModules: true, tenant: { select: { enabledModules: true } }, _count: { select: { assigned: true } } },
    orderBy: { createdAt: "asc" },
  });
  return Response.json({ users: users.map(({ enabledModules, tenant, ...person }) => ({ ...person, modules: parseUserModules(enabledModules, tenant.enabledModules, person.role) })) }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const user = await getModuleSession("settings");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  if (!isManager(user.role)) return Response.json({ message: "Personel ekleme yetkiniz yok." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "Personel bilgilerini kontrol edin. Parola en az 12 karakter olmalıdır." }, { status: 400 });

  const data = parsed.data;
  if (user.role === "ADMIN" && !data.modules?.length) return Response.json({ message: "Personele en az bir modül erişimi seçin." }, { status: 400 });
  const available = (user.modules ?? []) as TenantModule[];
  // A manager may create the account, but only the company administrator grants module access.
  const modules = user.role === "ADMIN" ? available.filter((module) => data.modules?.includes(module)) : [];
  try {
    const created = await db.user.create({
      data: { tenantId: user.tenantId, name: data.name, email: data.email.toLowerCase(), passwordHash: await hash(data.password, 12), role: data.role, enabledModules: JSON.stringify(modules) },
      select: { id: true, name: true, email: true, role: true, active: true, createdAt: true },
    });
    await db.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "user", entityId: created.id, action: "CREATED", changes: JSON.stringify({ role: data.role, modules }) } });
    return Response.json({ user: { ...created, modules } }, { status: 201 });
  } catch {
    return Response.json({ message: "Bu e-posta adresi firmada zaten kayıtlı olabilir." }, { status: 409 });
  }
}
