import { cookies } from "next/headers";

export async function POST() {
  (await cookies()).delete("zen_crm_session");
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
