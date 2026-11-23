import { redirect } from "next/navigation";
import { OrdersPage } from "@/components/orders-production";
import { getSession } from "@/lib/auth";

export default async function Page({ searchParams }: { searchParams: Promise<{ new?: string; customer?: string; offer?: string }> }) {
  const user = await getSession();
  if (!user) redirect("/login");
  const params = await searchParams;
  return <OrdersPage user={user} initialOpen={params.new === "1"} initialCustomer={params.customer || ""} initialOffer={params.offer || ""}/>;
}
