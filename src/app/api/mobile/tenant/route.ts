import { z } from "zod";
import { db } from "@/lib/db";

export async function GET(request: Request) {
  const slug = z.string().trim().min(2).max(80).safeParse(new URL(request.url).searchParams.get("slug"));
  if (!slug.success) return Response.json({ message: "Firma kısa kodunu kontrol edin." }, { status: 400 });
  const tenant = await db.tenant.findFirst({ where: { slug: slug.data.toLowerCase(), active: true }, select: { name: true, slug: true } });
  if (!tenant) return Response.json({ message: "Bu sunucuda aktif firma bulunamadı." }, { status: 404 });
  return Response.json({ tenant }, { headers: { "Cache-Control": "no-store" } });
}
