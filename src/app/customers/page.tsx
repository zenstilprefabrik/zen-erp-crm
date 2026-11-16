import { redirect } from "next/navigation";
import { CustomersPage } from "@/components/customers-page";
import { getSession } from "@/lib/auth";
export default async function Page({searchParams}:{searchParams:Promise<{q?:string;new?:string;edit?:string}>}){const user=await getSession();if(!user)redirect("/login");const params=await searchParams;return <CustomersPage user={user} initialQuery={params.q||""} openNew={params.new==="1"} initialEditId={params.edit||""}/>}
