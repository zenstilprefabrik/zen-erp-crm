import { redirect } from "next/navigation";
import { AccountingPage } from "@/components/accounting-page";
import { getSession } from "@/lib/auth";

export default async function Page() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (!user.modules?.includes("accounting") && !["ADMIN", "MANAGER"].includes(user.role)) redirect("/");
  return <AccountingPage user={user}/>;
}
