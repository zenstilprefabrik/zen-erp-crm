import { redirect } from "next/navigation";
import { Dashboard } from "@/components/dashboard";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";

export default async function Home() {
  if (!(await db.tenant.count())) redirect("/setup");
  const user = await getSession();
  if (!user) redirect("/login");
  return <Dashboard user={user} />;
}
