import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";
import { parseTRDate } from "@/lib/dates";
import { originAllowed } from "@/lib/http-security";
import { notifyWorkflowByEmail } from "@/lib/tenant-mail";

const schema = z.object({
  status: z.enum(["PLANLANDI", "HAZIRLIK", "URETIMDE", "KALITE_KONTROL", "TAMAMLANDI", "DURDURULDU"]).optional(),
  assignedToId: z.string().nullable().optional(),
  plannedStartAt: z.string().nullable().optional(),
  plannedEndAt: z.string().nullable().optional(),
  notes: z.string().trim().max(3000).nullable().optional(),
}).refine((data) => Object.keys(data).length > 0, "Değişiklik seçin.");

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getModuleSession("production");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  const canManage = isManager(user.role) || ["DEPARTMENT_MANAGER", "PRODUCTION", "PRODUCTION_PREFABRIC", "PRODUCTION_CONTAINER"].includes(user.role);
  if (!canManage) return Response.json({ message: "Üretim planını güncelleme yetkiniz bulunmuyor." }, { status: 403 });
  const { id } = await context.params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "Üretim bilgilerini kontrol edin." }, { status: 400 });
  const before = await db.productionJob.findFirst({ where: { id, tenantId: user.tenantId }, include: { order: { include: { items: { select: { productType: true } } } } } });
  if (!before) return Response.json({ message: "Üretim emri bulunamadı." }, { status: 404 });
  if (user.role === "PRODUCTION_PREFABRIC" && !before.order.items.some((item) => item.productType === "PREFABRIC")) return Response.json({ message: "Bu sipariş prefabrik üretim birimine ait değil." }, { status: 403 });
  if (user.role === "PRODUCTION_CONTAINER" && before.order.items.some((item) => item.productType === "PREFABRIC")) return Response.json({ message: "Bu sipariş konteyner üretim birimine ait değil." }, { status: 403 });
  const data = parsed.data;
  if (data.status === "KALITE_KONTROL") {
    const openTasks = await db.productionTask.count({ where: { tenantId: user.tenantId, jobId: id, status: { not: "TAMAMLANDI" } } });
    if (openTasks > 0) return Response.json({ message: "Kalite kontrolüne göndermeden önce eklenmiş tüm üretim iş kalemlerini tamamlayın." }, { status: 409 });
  }
  if (data.assignedToId !== undefined && !isManager(user.role)) return Response.json({ message: "Üretim sorumlusu atama yetkiniz bulunmuyor." }, { status: 403 });
  const update: { status?: string; assignedToId?: string | null; plannedStartAt?: Date | null; plannedEndAt?: Date | null; startedAt?: Date | null; completedAt?: Date | null; notes?: string | null } = {};
  if (data.status) update.status = data.status;
  if (data.assignedToId !== undefined) {
    if (data.assignedToId) {
      const assignee = await db.user.findFirst({ where: { id: data.assignedToId, tenantId: user.tenantId, active: true }, select: { id: true, role: true } });
      if (!assignee) return Response.json({ message: "Sorumlu personel bulunamadı." }, { status: 400 });
      const teamRoles = user.role === "PRODUCTION_PREFABRIC" ? ["PRODUCTION_PREFABRIC", "PRODUCTION_WORKER"] : user.role === "PRODUCTION_CONTAINER" ? ["PRODUCTION_CONTAINER", "PRODUCTION_WORKER"] : [];
      if (teamRoles.length && !teamRoles.includes(assignee.role)) return Response.json({ message: "Personel başka üretim birimine ait." }, { status: 403 });
    }
    update.assignedToId = data.assignedToId;
  }
  try {
    if (data.plannedStartAt !== undefined) update.plannedStartAt = data.plannedStartAt ? parseTRDate(data.plannedStartAt) : null;
    if (data.plannedEndAt !== undefined) update.plannedEndAt = data.plannedEndAt ? parseTRDate(data.plannedEndAt) : null;
  } catch { return Response.json({ message: "Planlanan tarihleri kontrol edin." }, { status: 400 }); }
  const effectiveStart = update.plannedStartAt !== undefined ? update.plannedStartAt : before.plannedStartAt;
  const effectiveEnd = update.plannedEndAt !== undefined ? update.plannedEndAt : before.plannedEndAt;
  if (effectiveStart && effectiveEnd && effectiveEnd < effectiveStart) return Response.json({ message: "Planlanan bitiş tarihi başlangıçtan önce olamaz." }, { status: 400 });
  if (data.notes !== undefined) update.notes = data.notes?.trim() || null;
  const now = new Date();
  if (data.status === "URETIMDE" && !before.startedAt) update.startedAt = now;
  if (data.status === "TAMAMLANDI") update.completedAt = now;
  if (data.status && data.status !== "TAMAMLANDI" && before.status === "TAMAMLANDI") update.completedAt = null;
  let enteredQuality = false;
  const result = await db.$transaction(async (tx) => {
    const job = await tx.productionJob.update({ where: { id }, data: update, include: { assignedTo: { select: { id: true, name: true } }, order: { select: { id: true, number: true, status: true, amount: true, customer: { select: { id: true, name: true, code: true } }, items: true } } } });
    if (data.status && !["IPTAL", "SEVK_EDILDI", "TAMAMLANDI"].includes(before.order.status)) {
      const orderStatus = data.status === "URETIMDE" || data.status === "KALITE_KONTROL" ? "URETIMDE" : data.status === "TAMAMLANDI" ? "HAZIR" : "ONAYLANDI";
      await tx.salesOrder.update({ where: { id: before.orderId }, data: { status: orderStatus, ...(data.status === "KALITE_KONTROL" || data.status === "TAMAMLANDI" ? { workflowStage: "KALITE_KONTROL" } : {}) } });
      if ((data.status === "KALITE_KONTROL" || data.status === "TAMAMLANDI") && before.order.workflowStage === "URETIM") {
        enteredQuality = true;
        await tx.orderWorkflowEvent.create({ data: { tenantId: user.tenantId, orderId: before.orderId, actorId: user.id, fromStage: "URETIM", toStage: "KALITE_KONTROL", note: "Üretim tamamlandı; kalite kontrolü bekleniyor." } });
        const recipients = await tx.user.findMany({ where: { tenantId: user.tenantId, active: true, role: "QUALITY" }, select: { id: true } });
        for (const recipient of recipients) await tx.notification.create({ data: { tenantId: user.tenantId, userId: recipient.id, title: "Kalite kontrol bekliyor", message: "Üretim planı tamamlandı; sipariş kalite kontrolüne gönderildi.", kind: "ORDER_WORKFLOW", dedupeKey: `production-job-quality:${before.orderId}:${recipient.id}` } });
      }
    }
    await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "production", entityId: id, action: "UPDATED", changes: JSON.stringify({ oldStatus: before.status, newStatus: data.status || before.status, assignedToId: update.assignedToId, plannedStartAt: update.plannedStartAt, plannedEndAt: update.plannedEndAt }) } });
    return job;
  });
  if (enteredQuality) await notifyWorkflowByEmail(user.tenantId, before.order.number, "Kalite Kontrol", ["QUALITY"]);
  if (["PRODUCTION", "PRODUCTION_PREFABRIC", "PRODUCTION_CONTAINER"].includes(user.role)) {
    const { amount: _amount, customer: _customer, items, ...safeOrder } = result.order;
    const safeItems = items.map(({ unitPrice: _unitPrice, total: _total, ...item }) => item);
    return Response.json({ job: { ...result, order: { ...safeOrder, items: safeItems } } });
  }
  return Response.json({ job: result });
}
