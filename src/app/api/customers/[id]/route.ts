import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";

const editSchema = z.object({ name: z.string().trim().min(2).max(180), type: z.enum(["FIRMA", "SAHIS", "KAMU", "BAYI", "DIGER"]), contactName: z.string().max(120).optional(), phone: z.string().trim().min(1, "Telefon numarası zorunludur.").max(40), alternatePhone: z.string().max(40).optional(), email: z.union([z.email(), z.literal("")]).optional(), website: z.string().max(180).optional(), city: z.string().max(100).optional(), district: z.string().max(100).optional(), address: z.string().max(500).optional(), postalCode: z.string().max(20).optional(), country: z.string().max(100).optional(), taxOffice: z.string().max(120).optional(), taxNumber: z.union([z.literal(""), z.string().regex(/^\d{10}$/)]).optional(), identityNumber: z.union([z.literal(""), z.string().regex(/^\d{11}$/)]).optional(), source: z.union([z.enum(["Telefon görüşmesi", "Şube ziyareti", "Şantiye ziyareti", "Müşteri adresi"]), z.literal("")]).optional(), industry: z.string().max(120).optional(), category: z.enum(["POTANSIYEL", "AKTIF", "PASIF", "ONEMLI"]), status: z.enum(["YENI", "GORUSULUYOR", "TEKLIF_VERILDI", "SIPARIS_VERILDI", "PASIF"]), description: z.string().max(3000).optional(), ownerId: z.string().optional() });
const select = { id: true, code: true, name: true, type: true, contactName: true, phone: true, alternatePhone: true, email: true, website: true, city: true, district: true, address: true, postalCode: true, country: true, taxOffice: true, taxNumber: true, identityNumber: true, source: true, industry: true, category: true, status: true, description: true, ownerId: true, createdAt: true, updatedAt: true, owner: { select: { id: true, name: true } }, meetings: { orderBy: { happenedAt: "desc" as const }, take: 8, select: { id: true, type: true, happenedAt: true, subject: true, result: true, user: { select: { name: true } } } }, tasks: { where: { status: { not: "TAMAMLANDI" } }, orderBy: { dueAt: "asc" as const }, take: 8, select: { id: true, title: true, dueAt: true, status: true, priority: true } }, offers: { orderBy: { date: "desc" as const }, take: 8, select: { id: true, number: true, date: true, subject: true, amount: true, currency: true, status: true } }, orders: { orderBy: { orderDate: "desc" as const }, take: 20, select: { id: true, number: true, orderDate: true, dueDate: true, status: true, amount: true, currency: true, production: { select: { number: true, status: true } } } }, _count: { select: { meetings: true, tasks: true, offers: true, orders: true } } };

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getModuleSession("customers");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  const { id } = await context.params;
  const canViewAll = isManager(user.role) || user.role === "ACCOUNTING";
  const customer = await db.customer.findFirst({ where: { id, tenantId: user.tenantId, archivedAt: null, ...(canViewAll ? {} : { ownerId: user.id }) }, select: { ...select, taxOffice: canViewAll, taxNumber: canViewAll, identityNumber: canViewAll, files: { orderBy: { createdAt: "desc" as const }, take: 20, select: { id: true, originalName: true, mimeType: true, size: true, description: true, createdAt: true, user: { select: { name: true } } } } } });
  if (!customer) return Response.json({ message: "Müşteri bulunamadı veya görüntüleme yetkiniz yok." }, { status: 404 });
  const activities = await db.auditLog.findMany({ where: { tenantId: user.tenantId, entityId: id, entity: "customer" }, select: { id: true, action: true, changes: true, createdAt: true, user: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 30 });
  return Response.json({ customer, activities });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getModuleSession("customers");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  if (user.role === "ACCOUNTING") return Response.json({ message: "Muhasebe rolü müşteri kayıtlarını görüntüleyebilir; değiştiremez." }, { status: 403 });
  const { id } = await context.params;
  const before = await db.customer.findFirst({ where: { id, tenantId: user.tenantId, archivedAt: null, ...(isManager(user.role) ? {} : { ownerId: user.id }) } });
  if (!before) return Response.json({ message: "Müşteri bulunamadı veya düzenleme yetkiniz yok." }, { status: 404 });
  const parsed = editSchema.safeParse(await request.json());
  if (!parsed.success) return Response.json({ message: "Lütfen zorunlu alanları kontrol edin." }, { status: 400 });
  const data = parsed.data;
  const ownerId = isManager(user.role) ? (data.ownerId === undefined ? (before.ownerId || user.id) : (data.ownerId || user.id)) : (before.ownerId || user.id);
  if (!(await db.user.findFirst({ where: { id: ownerId, tenantId: user.tenantId, active: true }, select: { id: true } }))) return Response.json({ message: "Seçilen personel bulunamadı." }, { status: 400 });
  const changes: Record<string, { old: unknown; new: unknown }> = {};
  for (const [key, value] of Object.entries({ ...data, ownerId })) {
    if (["taxOffice", "taxNumber", "identityNumber"].includes(key) && !isManager(user.role)) continue;
    const oldValue = (before as Record<string, unknown>)[key];
    const newValue = value || null;
    if (oldValue !== newValue && !(oldValue == null && newValue == null)) changes[key] = { old: oldValue, new: newValue };
  }
  const { taxOffice, taxNumber, identityNumber, ...publicData } = data;
  const customer = await db.customer.update({ where: { id }, data: { ...publicData, ...(isManager(user.role) ? { taxOffice, taxNumber, identityNumber } : {}), email: data.email?.toLowerCase() || null, ownerId }, select });
  if (Object.keys(changes).length) {
    await db.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "customer", entityId: id, action: changes.ownerId ? "OWNER_CHANGED" : "UPDATED", changes: JSON.stringify(changes) } });
    if (changes.ownerId) await db.notification.createMany({ data: [before.ownerId, ownerId].filter((recipient): recipient is string => !!recipient && recipient !== user.id).map((recipient) => ({ tenantId: user.tenantId, userId: recipient, title: "Müşteri sorumluluğu güncellendi", message: `Müşteri ${before.code} için sorumluluk değişti.`, kind: "OWNER_CHANGED", dedupeKey: `owner:${id}:${ownerId}:${recipient}` })) });
  }
  return Response.json({ customer });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  if (!originAllowed(_request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getModuleSession("customers");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  if (user.role !== "ADMIN") return Response.json({ message: "Müşteri arşivleme yetkisi yalnızca firma yöneticisindedir." }, { status: 403 });
  const { id } = await context.params;
  if (new URL(_request.url).searchParams.get("permanent") === "true") {
    const existing = await db.customer.findFirst({ where: { id, tenantId: user.tenantId, archivedAt: null }, select: { id: true, code: true, name: true, _count: { select: { meetings: true, tasks: true, offers: true, orders: true, files: true, salesDocuments: true } } } });
    if (!existing) return Response.json({ message: "Müşteri bulunamadı." }, { status: 404 });
    if (Object.values(existing._count).some((count) => count > 0)) return Response.json({ message: "Bu müşteriye bağlı görüşme, takip, teklif, sipariş veya dosya geçmişi var. Geçmişi korumak için müşteriyi arşivleyin." }, { status: 409 });
    await db.$transaction(async (tx) => {
      await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "customer", entityId: id, action: "DELETED", changes: JSON.stringify({ code: existing.code, name: existing.name }) } });
      await tx.customer.delete({ where: { id } });
    });
    return Response.json({ ok: true, permanentlyDeleted: true });
  }
  const customer = await db.customer.updateMany({ where: { id, tenantId: user.tenantId, archivedAt: null }, data: { archivedAt: new Date(), status: "PASIF" } });
  if (!customer.count) return Response.json({ message: "Müşteri bulunamadı." }, { status: 404 });
  await db.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "customer", entityId: id, action: "ARCHIVED" } });
  return Response.json({ ok: true });
}
