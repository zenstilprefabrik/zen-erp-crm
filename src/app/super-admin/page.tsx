import { redirect } from "next/navigation";
import { getSuperAdminSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { SuperAdminDashboard } from "@/components/super-admin-dashboard";

export default async function SuperAdminPage() {
  const admin = await getSuperAdminSession();
  if (!admin) redirect("/super-admin/login");
  const tenants = await db.tenant.findMany({
    select: { id: true, name: true, slug: true, active: true, enabledModules: true, createdAt: true, users: { where: { role: "ADMIN" }, orderBy: { createdAt: "asc" }, take: 1, select: { id: true, name: true, email: true } }, _count: { select: { users: true, customers: true } } },
    orderBy: { createdAt: "desc" },
  });
  return <SuperAdminDashboard admin={admin} initialTenants={tenants.map(({ enabledModules, users, ...tenant }) => ({ ...tenant, modules: JSON.parse(enabledModules) as string[], administrator: users[0] ?? null, createdAt: tenant.createdAt.toISOString() }))} />;
}
