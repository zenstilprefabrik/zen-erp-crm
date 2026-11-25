import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";
import { parseTRDate } from "@/lib/dates";
import { originAllowed } from "@/lib/http-security";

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
  const canManage = isManager(user.role) || user.role === "PRODUCTION";
  if (!canManage) return Response.json({ message: "Üretim planını güncelleme yetkiniz bulunmuyor." }, { status: 403 });
  const { id } = await context.params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "Üretim bilgilerini kontrol edin." }, { status: 400 });
  const before = await db.productionJob.findFirst({ where: { id, tenantId: user.tenantId }, include: { order: true } });
  if (!before) return Response.json({ message: "Üretim emri bulunamadı." }, { status: 404 });
  const data = parsed.data;
  if (data.assignedToId !== undefined && !isManager(user.role)) return Response.json({ message: "Üretim sorumlusu atama yetkiniz bulunmuyor." }, { status: 403 });
  const update: { status?: string; assignedToId?: string | null; plannedStartAt?: Date | null; plannedEndAt?: Date | null; startedAt?: Date | null; completedAt?: Date | null; notes?: string | null } = {};
  if (data.status) update.status = data.status;
  if (data.assignedToId !== undefined) {
    if (data.assignedToId && !(await db.user.findFirst({ where: { id: data.assignedToId, tenantId: user.tenantId, active: true }, select: { id: true } }))) return Response.json({ message: "Sorumlu personel bulunamadı." }, { status: 400 });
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
  const result = await db.$transaction(async (tx) => {
    const job = await tx.productionJob.update({ where: { id }, data: update, include: { assignedTo: { select: { id: true, name: true } }, order: { select: { id: true, number: true, status: true, amount: true, customer: { select: { id: true, name: true, code: true } }, items: true } } } });
    if (data.status && !["IPTAL", "SEVK_EDILDI", "TAMAMLANDI"].includes(before.order.status)) {
      const orderStatus = data.status === "URETIMDE" || data.status === "KALITE_KONTROL" ? "URETIMDE" : data.status === "TAMAMLANDI" ? "HAZIR" : "ONAYLANDI";
      await tx.salesOrder.update({ where: { id: before.orderId }, data: { status: orderStatus } });
    }
    await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "production", entityId: id, action: "UPDATED", changes: JSON.stringify({ oldStatus: before.status, newStatus: data.status || before.status, assignedToId: update.assignedToId, plannedStartAt: update.plannedStartAt, plannedEndAt: update.plannedEndAt }) } });
    return job;
  });
  return Response.json({ job: result });
}
