import { z } from "zod";
import { db } from "@/lib/db";
import { getSession, isManager } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";
import { notifyWorkflowByEmail } from "@/lib/tenant-mail";

const schema = z.object({ status: z.enum(["BEKLIYOR", "DEVAM_EDIYOR", "TAMAMLANDI"]).optional(), assignedToId: z.string().nullable().optional(), note: z.string().trim().max(1000).nullable().optional() }).refine((value) => Object.keys(value).length > 0);

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getSession();
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  if (!user.modules?.includes("production") && !user.modules?.includes("assembly") && !["ADMIN", "MANAGER"].includes(user.role)) return Response.json({ message: "Bu modüle erişiminiz yok." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "Üretim adımı bilgilerini kontrol edin." }, { status: 400 });
  const { id } = await context.params;
  const task = await db.productionTask.findFirst({ where: { id, tenantId: user.tenantId }, include: { job: { select: { orderId: true, order: { select: { userId: true, items: { select: { productType: true } } } } } } } });
  if (!task) return Response.json({ message: "Üretim adımı bulunamadı." }, { status: 404 });
  if (user.role === "PRODUCTION_PREFABRIC" && !task.job.order.items.some((item) => item.productType === "PREFABRIC")) return Response.json({ message: "Bu sipariş prefabrik üretim birimine ait değil." }, { status: 403 });
  if (user.role === "PRODUCTION_CONTAINER" && task.job.order.items.some((item) => item.productType === "PREFABRIC")) return Response.json({ message: "Bu sipariş konteyner üretim birimine ait değil." }, { status: 403 });
  const manager = isManager(user.role) || user.role === "DEPARTMENT_MANAGER";
  const assignedWorker = task.assignedToId === user.id;
  const departmentLead = task.department === "ASSEMBLY" ? ["ASSEMBLY", "SITE_CHIEF", "PRODUCTION", "PRODUCTION_PREFABRIC", "PRODUCTION_CONTAINER"].includes(user.role) : ["PRODUCTION", "PRODUCTION_PREFABRIC", "PRODUCTION_CONTAINER"].includes(user.role);
  if (!manager && !assignedWorker && !departmentLead) return Response.json({ message: "Bu üretim adımında işlem yetkiniz bulunmuyor." }, { status: 403 });
  const data = parsed.data;
  if (data.assignedToId !== undefined) {
    if (!manager && !departmentLead) return Response.json({ message: "Personel atama yetkiniz bulunmuyor." }, { status: 403 });
    if (data.assignedToId) {
      const assignee = await db.user.findFirst({ where: { id: data.assignedToId, tenantId: user.tenantId, active: true }, select: { id: true, role: true } });
      if (!assignee) return Response.json({ message: "Personel bulunamadı." }, { status: 400 });
      const teamRoles = task.department === "ASSEMBLY" ? ["ASSEMBLY", "SITE_CHIEF"] : user.role === "PRODUCTION_PREFABRIC" ? ["PRODUCTION_PREFABRIC", "PRODUCTION_WORKER"] : user.role === "PRODUCTION_CONTAINER" ? ["PRODUCTION_CONTAINER", "PRODUCTION_WORKER"] : [];
      if (teamRoles.length && !teamRoles.includes(assignee.role)) return Response.json({ message: "Personel başka üretim birimine ait." }, { status: 403 });
    }
  }
  const now = new Date();
  const update: { status?: string; assignedToId?: string | null; note?: string | null; startedAt?: Date; completedAt?: Date } = {};
  if (data.assignedToId !== undefined) update.assignedToId = data.assignedToId;
  if (data.note !== undefined) update.note = data.note?.trim() || null;
  if (data.status) {
    update.status = data.status;
    if (data.status === "DEVAM_EDIYOR" && !task.startedAt) update.startedAt = now;
    if (data.status === "TAMAMLANDI") {
      if (!task.startedAt) return Response.json({ message: "İşi tamamlamadan önce başlangıç kaydı girin." }, { status: 409 });
      update.completedAt = now;
    }
  }
  let enteredQuality = false;
  let completedOrderNumber = "";
  const updated = await db.$transaction(async (tx) => {
    const result = await tx.productionTask.update({ where: { id }, data: update, include: { assignedTo: { select: { id: true, name: true } } } });
    await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "production-task", entityId: id, action: "UPDATED", changes: JSON.stringify({ status: result.status, assignedToId: result.assignedToId, startedAt: result.startedAt, completedAt: result.completedAt }) } });
    if (result.status === "TAMAMLANDI") {
      const remaining = await tx.productionTask.count({ where: { tenantId: user.tenantId, jobId: task.jobId, status: { not: "TAMAMLANDI" } } });
      if (remaining === 0) {
        const job = await tx.productionJob.findFirst({ where: { id: task.jobId, tenantId: user.tenantId }, select: { orderId: true, order: { select: { workflowStage: true } } } });
        if (job?.order.workflowStage === "URETIM") {
          await tx.salesOrder.update({ where: { id: job.orderId }, data: { workflowStage: "KALITE_KONTROL" } });
          await tx.orderWorkflowEvent.create({ data: { tenantId: user.tenantId, orderId: job.orderId, actorId: user.id, fromStage: "URETIM", toStage: "KALITE_KONTROL", note: "Üretim iş kalemleri tamamlandı; kalite kontrolüne gönderildi." } });
          await tx.productionJob.update({ where: { id: task.jobId }, data: { status: "KALITE_KONTROL" } });
          enteredQuality = true;
          const order = await tx.salesOrder.findUnique({ where: { id: job.orderId }, select: { number: true } });
          completedOrderNumber = order?.number || "";
          const qualityUsers = await tx.user.findMany({ where: { tenantId: user.tenantId, active: true, role: "QUALITY" }, select: { id: true } });
          for (const recipient of qualityUsers) await tx.notification.create({ data: { tenantId: user.tenantId, userId: recipient.id, title: "Kalite kontrol bekliyor", message: "Üretim planı tamamlandı; sipariş kalite kontrolüne gönderildi.", kind: "ORDER_WORKFLOW", dedupeKey: `production-complete:${job.orderId}:${recipient.id}` } });
        }
      }
    }
    return result;
  });
  if (enteredQuality && completedOrderNumber) await notifyWorkflowByEmail(user.tenantId, completedOrderNumber, "Kalite Kontrol", ["QUALITY"]);
  return Response.json({ task: updated });
}
