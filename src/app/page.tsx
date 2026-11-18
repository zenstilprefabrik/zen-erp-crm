import { redirect } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { Dashboard } from "@/components/dashboard";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";

export default function Home() {
  return <Suspense fallback={<div className="loading-panel">Çalışma alanı hazırlanıyor…</div>}><HomeContent /></Suspense>;
}

async function HomeContent() {
  await connection();
  if (!(await db.tenant.count())) redirect("/setup");
  const user = await getSession();
  if (!user) redirect("/login");
  return <Dashboard user={user} />;
}
