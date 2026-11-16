import { redirect } from "next/navigation";
import { getSuperAdminSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { SuperAdminDashboard } from "@/components/super-admin-dashboard";

export default async function SuperAdminPage() {
  const admin = await getSuperAdminSession();
  if (!admin) redirect("/super-admin/login");
  const tenants = await db.tenant.findMany({
    select: { id: true, name: true, slug: true, active: true, createdAt: true, _count: { select: { users: true, customers: true } } },
    orderBy: { createdAt: "desc" },
  });
  return <SuperAdminDashboard admin={admin} initialTenants={tenants.map((tenant) => ({ ...tenant, createdAt: tenant.createdAt.toISOString() }))} />;
}
