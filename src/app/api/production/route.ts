import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";

export async function GET() {
  const user = await getModuleSession("production");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  const where = isManager(user.role) || user.role === "PRODUCTION"
    ? { tenantId: user.tenantId, order: { status: { not: "IPTAL" } } }
    : { tenantId: user.tenantId, order: { status: { not: "IPTAL" }, OR: [{ customer: { ownerId: user.id } }, { production: { assignedToId: user.id } }] } };
  const [jobs, users] = await Promise.all([
    db.productionJob.findMany({ where, include: { order: { select: { id: true, number: true, status: true, amount: true, currency: true, orderDate: true, dueDate: true, notes: true, customer: { select: { id: true, name: true, code: true } }, items: true } }, assignedTo: { select: { id: true, name: true } } }, orderBy: [{ plannedEndAt: "asc" }, { createdAt: "desc" }], take: 200 }),
    isManager(user.role) ? db.user.findMany({ where: { tenantId: user.tenantId, active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [],
  ]);
  return Response.json({ jobs, users });
}
