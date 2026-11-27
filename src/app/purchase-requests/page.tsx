import { redirect } from "next/navigation";
import { PurchaseRequestsPage } from "@/components/purchase-requests-page";
import { getSession } from "@/lib/auth";

export default async function Page() {
  const user = await getSession();
  if (!user) redirect("/login");
  return <PurchaseRequestsPage user={user} />;
}
