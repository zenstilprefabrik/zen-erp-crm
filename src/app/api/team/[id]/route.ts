import { z } from "zod";
import { hash } from "bcryptjs";
import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";
import { allTenantModules, parseUserModules, type TenantModule } from "@/lib/modules";
import { originAllowed } from "@/lib/http-security";

const moduleSchema = z.array(z.enum([...allTenantModules] as [TenantModule, ...TenantModule[]]));
const schema = z.object({
  role: z.enum(["MANAGER", "SALES", "ACCOUNTING", "TECHNICAL_OFFICE", "COSTING", "PURCHASING", "PRODUCTION", "PRODUCTION_PREFABRIC", "PRODUCTION_CONTAINER", "QUALITY", "ASSEMBLY", "SHIPPING", "SITE_CHIEF", "PRODUCTION_WORKER", "DEPARTMENT_MANAGER", "OTHER"]).optional(),
  active: z.boolean().optional(),
  modules: moduleSchema.optional(),
  name: z.string().trim().min(2).max(100).optional(),
  email: z.email().optional(),
  password: z.string().min(12).max(100).optional(),
}).refine((data) => Object.values(data).some((value) => value !== undefined));

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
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
    select: { id: true, name: true, email: true, role: true, active: true, enabledModules: true, tenant: { select: { enabledModules: true } } },
  });
  if (!before) return Response.json({ message: "Personel bulunamadı." }, { status: 404 });
  if (before.role === "ADMIN" && id !== user.id) return Response.json({ message: "Firma yöneticisi hesabı bu ekrandan değiştirilemez." }, { status: 403 });
  if (before.role === "ADMIN" && (parsed.data.role !== undefined || parsed.data.active !== undefined || parsed.data.modules !== undefined)) return Response.json({ message: "Firma yöneticisinin rolü, durumu ve modülleri değiştirilemez." }, { status: 400 });
  if (parsed.data.modules !== undefined && before.role === "ADMIN") return Response.json({ message: "Firma yöneticisinin erişimi Super Admin tarafından açılan modüllerle belirlenir." }, { status: 400 });
  if ((parsed.data.name !== undefined || parsed.data.email !== undefined || parsed.data.password !== undefined) && user.role !== "ADMIN") return Response.json({ message: "Personel bilgileri ve parolası yalnızca firma yöneticisi tarafından değiştirilebilir." }, { status: 403 });

  const { modules, ...otherChanges } = parsed.data;
  const availableModules = (user.modules ?? []) as TenantModule[];
  const changes = {
    ...otherChanges,
    ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
    ...(parsed.data.email !== undefined ? { email: parsed.data.email.toLowerCase() } : {}),
    ...(parsed.data.password ? { passwordHash: await hash(parsed.data.password, 12) } : {}),
    ...(modules !== undefined ? { enabledModules: JSON.stringify(availableModules.filter((module) => modules.includes(module))) } : {}),
  };
  let result;
  try {
    result = await db.user.update({
      where: { id },
      data: changes,
      select: { id: true, name: true, email: true, role: true, active: true, createdAt: true, enabledModules: true, tenant: { select: { enabledModules: true } } },
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") return Response.json({ message: "Bu e-posta adresi firmada zaten kullanılıyor." }, { status: 409 });
    throw error;
  }
  const effectiveModules = parseUserModules(result.enabledModules, result.tenant.enabledModules, result.role);
  await db.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "user", entityId: id, action: "UPDATED", changes: JSON.stringify({ old: { name: before.name, email: before.email, role: before.role, active: before.active, modules: parseUserModules(before.enabledModules, before.tenant.enabledModules, before.role) }, new: { ...otherChanges, ...(parsed.data.name !== undefined ? { name: result.name } : {}), ...(parsed.data.email !== undefined ? { email: result.email } : {}), ...(parsed.data.password ? { passwordChanged: true } : {}), ...(modules !== undefined ? { modules: effectiveModules } : {}) } }) } });
  const { enabledModules: _enabledModules, tenant: _tenant, ...publicUser } = result;
  return Response.json({ user: { ...publicUser, modules: effectiveModules } });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getModuleSession("settings");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  if (user.role !== "ADMIN") return Response.json({ message: "Personel silme yetkisi yalnızca firma yöneticisindedir." }, { status: 403 });
  const { id } = await context.params;
  if (id === user.id) return Response.json({ message: "Kendi hesabınızı silemezsiniz." }, { status: 400 });
  const person = await db.user.findFirst({ where: { id, tenantId: user.tenantId }, select: { id: true, name: true, role: true, active: true } });
  if (!person) return Response.json({ message: "Personel bulunamadı." }, { status: 404 });
  if (person.role === "ADMIN") return Response.json({ message: "Firma yöneticisi hesabı bu ekrandan silinemez." }, { status: 403 });
  if (!person.active) return Response.json({ message: "Personel hesabı zaten kapalı." }, { status: 409 });

  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id }, data: { active: false } });
    const assignedCustomers = await tx.customer.findMany({ where: { tenantId: user.tenantId, ownerId: id, archivedAt: null }, select: { id: true, name: true } });
    if (assignedCustomers.length) {
      await tx.customer.updateMany({ where: { tenantId: user.tenantId, ownerId: id, archivedAt: null }, data: { ownerId: user.id } });
      await tx.auditLog.createMany({ data: assignedCustomers.map((customer) => ({ tenantId: user.tenantId, userId: user.id, entity: "customer", entityId: customer.id, action: "OWNER_CHANGED", changes: JSON.stringify({ old: person.name, new: user.name, reason: "Personel erişimi kapatıldı" }) })) });
    }
    await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "user", entityId: id, action: "DEACTIVATED", changes: JSON.stringify({ name: person.name, reason: "Firma yöneticisi tarafından silindi" }) } });
  });
  return Response.json({ ok: true, deactivated: true });
}
