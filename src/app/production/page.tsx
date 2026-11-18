import { redirect } from "next/navigation";
import { ProductionPage } from "@/components/orders-production";
import { getSession } from "@/lib/auth";

export default async function Page() {
  const user = await getSession();
  if (!user) redirect("/login");
  return <ProductionPage user={user}/>;
}
