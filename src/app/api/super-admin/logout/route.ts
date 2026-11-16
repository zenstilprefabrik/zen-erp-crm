import { cookies } from "next/headers";

export async function POST() {
  (await cookies()).delete("zen_super_admin_session");
  return Response.json({ ok: true });
}
