import { z } from "zod";
import { db } from "@/lib/db";
import { getSession, isManager } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";
import { assemblyWorkItemOptions, productionWorkItemOptions, productionUnitForTypes } from "@/lib/order-workflow";

const schema = z.object({ jobId: z.string().min(1), category: z.string().trim().min(2).max(180), department: z.enum(["PRODUCTION", "ASSEMBLY"]) });

export async function POST(request: Request) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getSession();
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  if (!isManager(user.role) && !["DEPARTMENT_MANAGER", "PRODUCTION", "PRODUCTION_PREFABRIC", "PRODUCTION_CONTAINER", "ASSEMBLY"].includes(user.role)) return Response.json({ message: "Üretim veya montaj planını düzenleme yetkiniz yok." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "İş kalemi kategorisini seçin." }, { status: 400 });
  const job = await db.productionJob.findFirst({ where: { id: parsed.data.jobId, tenantId: user.tenantId }, include: { order: { select: { orderType: true, items: { select: { productType: true } } } } } });
  if (!job) return Response.json({ message: "Üretim planı bulunamadı." }, { status: 404 });
  const productTypes = job.order.items.map((item) => item.productType || "MATERIAL");
  const allowedOptions = parsed.data.department === "PRODUCTION" ? productionWorkItemOptions : assemblyWorkItemOptions;
  if (!productTypes.some((type) => allowedOptions[type]?.includes(parsed.data.category))) return Response.json({ message: "Bu ürün türü için seçilen iş kalemi geçerli değil." }, { status: 400 });
  if (parsed.data.department === "PRODUCTION" && user.role === "PRODUCTION_PREFABRIC" && productionUnitForTypes(productTypes) !== user.role) return Response.json({ message: "Bu sipariş prefabrik üretim birimine ait değil." }, { status: 403 });
  if (parsed.data.department === "PRODUCTION" && user.role === "PRODUCTION_CONTAINER" && productionUnitForTypes(productTypes) !== user.role) return Response.json({ message: "Bu sipariş konteyner üretim birimine ait değil." }, { status: 403 });
  if (parsed.data.department === "ASSEMBLY" && !isManager(user.role) && !["DEPARTMENT_MANAGER", "PRODUCTION", "PRODUCTION_PREFABRIC", "PRODUCTION_CONTAINER", "ASSEMBLY"].includes(user.role)) return Response.json({ message: "Montaj iş kalemi ekleme yetkiniz yok." }, { status: 403 });
  const max = await db.productionTask.aggregate({ where: { tenantId: user.tenantId, jobId: job.id, department: parsed.data.department }, _max: { sortOrder: true } });
  const task = await db.productionTask.create({ data: { tenantId: user.tenantId, jobId: job.id, name: parsed.data.category, department: parsed.data.department, optional: true, sortOrder: (max._max.sortOrder ?? -1) + 1 }, include: { assignedTo: { select: { id: true, name: true } } } });
  await db.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "production-task", entityId: task.id, action: "CREATED", changes: JSON.stringify({ jobId: job.id, category: task.name }) } });
  return Response.json({ task }, { status: 201 });
}
