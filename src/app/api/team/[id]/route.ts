import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";
import { allTenantModules, parseUserModules, type TenantModule } from "@/lib/modules";

const moduleSchema = z.array(z.enum([...allTenantModules] as [TenantModule, ...TenantModule[]]));
const schema = z.object({
  role: z.enum(["MANAGER", "SALES", "ACCOUNTING", "PURCHASING", "PRODUCTION", "OTHER"]).optional(),
  active: z.boolean().optional(),
  modules: moduleSchema.optional(),
}).refine((data) => data.role !== undefined || data.active !== undefined || data.modules !== undefined);

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getModuleSession("settings");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  if (!isManager(user.role)) return Response.json({ message: "Personel yönetimi yetkiniz yok." }, { status: 403 });

  const { id } = await context.params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "Personel değişikliklerini kontrol edin." }, { status: 400 });
  if (id === user.id && parsed.data.active === false) return Response.json({ message: "Kendi hesabınızı kapatamazsınız." }, { status: 400 });
  if (parsed.data.modules !== undefined && user.role !== "ADMIN") return Response.json({ message: "Modül erişimlerini yalnızca firma yöneticisi değiştirebilir." }, { status: 403 });

  const before = await db.user.findFirst({
    where: { id, tenantId: user.tenantId },
    select: { id: true, role: true, active: true, enabledModules: true, tenant: { select: { enabledModules: true } } },
  });
  if (!before) return Response.json({ message: "Personel bulunamadı." }, { status: 404 });
  if (parsed.data.modules !== undefined && before.role === "ADMIN") return Response.json({ message: "Firma yöneticisinin erişimi Super Admin tarafından açılan modüllerle belirlenir." }, { status: 400 });

  const { modules, ...otherChanges } = parsed.data;
  const availableModules = (user.modules ?? []) as TenantModule[];
  const changes = {
    ...otherChanges,
    ...(modules !== undefined ? { enabledModules: JSON.stringify(availableModules.filter((module) => modules.includes(module) || module === "purchase-requests")) } : {}),
  };
  const result = await db.user.update({
    where: { id },
    data: changes,
    select: { id: true, name: true, email: true, role: true, active: true, createdAt: true, enabledModules: true, tenant: { select: { enabledModules: true } } },
  });
  const effectiveModules = parseUserModules(result.enabledModules, result.tenant.enabledModules, result.role);
  await db.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "user", entityId: id, action: "UPDATED", changes: JSON.stringify({ old: { role: before.role, active: before.active, modules: parseUserModules(before.enabledModules, before.tenant.enabledModules, before.role) }, new: { ...otherChanges, ...(modules !== undefined ? { modules: effectiveModules } : {}) } }) } });
  const { enabledModules: _enabledModules, tenant: _tenant, ...publicUser } = result;
  return Response.json({ user: { ...publicUser, modules: effectiveModules } });
}
