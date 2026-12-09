import { db } from "@/lib/db";
import { getSession, isManager } from "@/lib/auth";

export async function GET() {
  const user = await getSession();
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  if (!user.modules?.includes("production") && !user.modules?.includes("assembly") && !["ADMIN", "MANAGER"].includes(user.role)) return Response.json({ message: "Bu modüle erişiminiz yok." }, { status: 403 });
  const productionStaff = ["PRODUCTION", "PRODUCTION_PREFABRIC", "PRODUCTION_CONTAINER", "PRODUCTION_WORKER"].includes(user.role);
  const productionTypeFilter = user.role === "PRODUCTION_PREFABRIC" ? { items: { some: { productType: "PREFABRIC" } } } : user.role === "PRODUCTION_CONTAINER" ? { items: { some: { OR: [{ productType: { not: "PREFABRIC" } }, { productType: null }] } } } : {};
  const where = isManager(user.role) || user.role === "DEPARTMENT_MANAGER"
    ? { tenantId: user.tenantId, order: { status: { not: "IPTAL" } } }
    : productionStaff
      ? { tenantId: user.tenantId, order: { status: { not: "IPTAL" }, ...productionTypeFilter } }
    : user.role === "ASSEMBLY" || user.role === "SITE_CHIEF"
      ? { tenantId: user.tenantId, order: { status: { not: "IPTAL" } }, tasks: { some: { department: "ASSEMBLY" } } }
      : { tenantId: user.tenantId, order: { status: { not: "IPTAL" }, OR: [{ customer: { ownerId: user.id } }, { production: { assignedToId: user.id } }] } };
  const [jobs, users] = await Promise.all([
    productionStaff
      ? db.productionJob.findMany({ where, include: { order: { select: { id: true, number: true, status: true, workflowStage: true, orderType: true, orderDate: true, dueDate: true, items: { select: { id: true, name: true, description: true, quantity: true, unit: true, productType: true, productSubtype: true, dimensions: true } }, documents: { select: { id: true, documentType: true, originalName: true } } } }, tasks: { orderBy: { sortOrder: "asc" }, include: { assignedTo: { select: { id: true, name: true } } } }, assignedTo: { select: { id: true, name: true } } }, orderBy: [{ plannedEndAt: "asc" }, { createdAt: "desc" }], take: 200 })
      : db.productionJob.findMany({ where, include: { order: { select: { id: true, number: true, status: true, workflowStage: true, orderType: true, amount: true, currency: true, orderDate: true, dueDate: true, notes: true, customer: { select: { id: true, name: true, code: true } }, items: true, documents: { select: { id: true, documentType: true, originalName: true } } } }, tasks: { orderBy: { sortOrder: "asc" }, include: { assignedTo: { select: { id: true, name: true } } } }, assignedTo: { select: { id: true, name: true } } }, orderBy: [{ plannedEndAt: "asc" }, { createdAt: "desc" }], take: 200 }),
    ["ADMIN", "MANAGER", "DEPARTMENT_MANAGER", "PRODUCTION", "PRODUCTION_PREFABRIC", "PRODUCTION_CONTAINER", "ASSEMBLY"].includes(user.role) ? db.user.findMany({ where: { tenantId: user.tenantId, active: true, ...(user.role === "PRODUCTION_PREFABRIC" ? { role: { in: ["PRODUCTION_PREFABRIC", "PRODUCTION_WORKER", "ASSEMBLY", "SITE_CHIEF"] } } : user.role === "PRODUCTION_CONTAINER" ? { role: { in: ["PRODUCTION_CONTAINER", "PRODUCTION_WORKER", "ASSEMBLY", "SITE_CHIEF"] } } : {}) }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [],
  ]);
  return Response.json({ jobs, users });
}
