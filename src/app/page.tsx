import { redirect } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { Dashboard } from "@/components/dashboard";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import type { TenantModule } from "@/lib/modules";

const moduleLanding: Partial<Record<TenantModule, string>> = {
  customers: "/customers", meetings: "/meetings", tasks: "/tasks", offers: "/offers", orders: "/orders",
  "technical-office": "/orders?workflow=TEKNIK_OFIS", costing: "/orders?workflow=MALIYET", accounting: "/accounting",
  purchasing: "/orders?workflow=SATINALMA", "purchase-requests": "/purchase-requests", production: "/production",
  quality: "/orders?workflow=KALITE_KONTROL", assembly: "/production?department=ASSEMBLY", shipping: "/orders?workflow=SEVK",
  calls: "/calls", calendar: "/calendar", notifications: "/notifications", reports: "/reports", settings: "/settings",
};

export default function Home() {
  return <Suspense fallback={<div className="loading-panel">Çalışma alanı hazırlanıyor…</div>}><HomeContent /></Suspense>;
}

async function HomeContent() {
  await connection();
  if (!(await db.tenant.count())) redirect("/setup");
  const user = await getSession();
  if (!user) redirect("/login");
  if (!user.modules?.includes("dashboard")) {
    const landing = (user.modules as TenantModule[] | undefined)?.map((module) => moduleLanding[module]).find(Boolean);
    if (landing) redirect(landing);
  }
  return <Dashboard user={user} />;
}
