import {redirect} from "next/navigation";
import {CustomerDetail} from "@/components/customer-detail";
import {getSession} from "@/lib/auth";
export default async function Page({params}:{params:Promise<{id:string}>}){const user=await getSession();if(!user)redirect("/login");const {id}=await params;return <CustomerDetail user={user} id={id}/>}
