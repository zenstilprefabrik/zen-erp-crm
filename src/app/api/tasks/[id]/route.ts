import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";
import { parseTRDate } from "@/lib/dates";

const schema = z.object({ status: z.enum(["YENI", "DEVAM_EDIYOR", "TAMAMLANDI", "ERTELENDI", "IPTAL"]), dueAt: z.string().optional(), reason: z.string().max(1000).optional(), completedNote: z.string().max(2000).optional() });

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getModuleSession("tasks");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  const { id } = await context.params;
  const task = await db.task.findFirst({ where: { id, tenantId: user.tenantId, ...(isManager(user.role) ? {} : { assigneeId: user.id }) }, include: { customer: { select: { id: true, name: true } }, assignee: { select: { name: true } }, creator: { select: { name: true } }, notes: { orderBy: { createdAt: "asc" }, include: { author: { select: { name: true } } } } } });
  if (!task) return Response.json({ message: "İş bulunamadı veya görüntüleme yetkiniz yok." }, { status: 404 });
  return Response.json({ task });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getModuleSession("tasks");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  const { id } = await context.params;
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return Response.json({ message: "İşlem bilgilerini kontrol edin." }, { status: 400 });
  const before = await db.task.findFirst({ where: { id, tenantId: user.tenantId, ...(isManager(user.role) ? {} : { assigneeId: user.id }) } });
  if (!before) return Response.json({ message: "İş bulunamadı veya yetkiniz yok." }, { status: 404 });
  let dueAt: Date | undefined;
  try { if (parsed.data.dueAt) dueAt = parseTRDate(parsed.data.dueAt); } catch { return Response.json({ message: "Yeni tarih bilgisini kontrol edin." }, { status: 400 }); }
  if (parsed.data.status === "ERTELENDI" && (!dueAt || !parsed.data.reason)) return Response.json({ message: "Erteleme için yeni tarih ve gerekçe girin." }, { status: 400 });
  const task = await db.task.update({ where: { id }, data: { status: parsed.data.status, ...(dueAt ? { dueAt } : {}), ...(parsed.data.completedNote ? { completedNote: parsed.data.completedNote } : {}) }, include: { customer: { select: { name: true } }, assignee: { select: { id: true, name: true } } } });
  const action = parsed.data.status === "ERTELENDI" ? "POSTPONED" : parsed.data.status;
  await db.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "task", entityId: id, action, changes: parsed.data.status === "ERTELENDI" ? JSON.stringify({ newDueAt: dueAt, reason: parsed.data.reason }) : null } });
  const recipients = new Set([before.assigneeId, before.creatorId].filter((recipient) => recipient !== user.id));
  await Promise.all([...recipients].map((recipient) => {
    const dedupeKey = `task-${parsed.data.status}:${task.id}:${dueAt?.toISOString() || task.dueAt.toISOString()}:${recipient}`;
    return db.notification.upsert({ where: { tenantId_dedupeKey: { tenantId: user.tenantId, dedupeKey } }, create: { tenantId: user.tenantId, userId: recipient, title: parsed.data.status === "TAMAMLANDI" ? "Takip işi tamamlandı" : parsed.data.status === "ERTELENDI" ? "Takip işi ertelendi" : "Takip işi güncellendi", message: task.title, kind: `TASK_${parsed.data.status}`, dedupeKey }, update: {} });
  }));
  return Response.json({ task });
}
