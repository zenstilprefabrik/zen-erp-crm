import { z } from "zod";
import { db } from "@/lib/db";
import { getSession, isManager } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";
import { prefabWorkItemCategories } from "@/lib/order-workflow";

const schema = z.object({ jobId: z.string().min(1), category: z.enum(prefabWorkItemCategories) });

export async function POST(request: Request) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getSession();
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  if (!isManager(user.role) && !["DEPARTMENT_MANAGER", "PRODUCTION"].includes(user.role)) return Response.json({ message: "Prefabrik üretim planını düzenleme yetkiniz yok." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "İş kalemi kategorisini seçin." }, { status: 400 });
  const job = await db.productionJob.findFirst({ where: { id: parsed.data.jobId, tenantId: user.tenantId }, include: { order: { select: { items: { select: { productType: true } } } } } });
  if (!job) return Response.json({ message: "Üretim planı bulunamadı." }, { status: 404 });
  if (!job.order.items.some((item) => item.productType === "PREFABRIC")) return Response.json({ message: "Bu iş kalemi yalnızca prefabrik sipariş planına eklenebilir." }, { status: 409 });
  const max = await db.productionTask.aggregate({ where: { tenantId: user.tenantId, jobId: job.id, department: "PRODUCTION" }, _max: { sortOrder: true } });
  const task = await db.productionTask.create({ data: { tenantId: user.tenantId, jobId: job.id, name: parsed.data.category, department: "PRODUCTION", optional: true, sortOrder: (max._max.sortOrder ?? -1) + 1 }, include: { assignedTo: { select: { id: true, name: true } } } });
  await db.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "production-task", entityId: task.id, action: "CREATED", changes: JSON.stringify({ jobId: job.id, category: task.name }) } });
  return Response.json({ task }, { status: 201 });
}
