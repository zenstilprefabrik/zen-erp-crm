import { redirect } from "next/navigation";
import { PurchaseMaterialsPage } from "@/components/purchase-materials-page";
import { getSession } from "@/lib/auth";

export default async function Page() {
  const user = await getSession();
  if (!user) redirect("/login");
  return <PurchaseMaterialsPage user={user} />;
}
