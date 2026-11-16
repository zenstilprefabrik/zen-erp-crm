import { z } from "zod";
import { db } from "@/lib/db";
import { getSuperAdminSession } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";

const schema = z.object({ active: z.boolean() });

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const admin = await getSuperAdminSession();
  if (!admin) return Response.json({ message: "Super Admin oturumu gerekiyor." }, { status: 401 });
  const { id } = await context.params;
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return Response.json({ message: "Firma durumunu kontrol edin." }, { status: 400 });
  const tenant = await db.tenant.updateMany({ where: { id }, data: { active: parsed.data.active } });
  if (!tenant.count) return Response.json({ message: "Firma bulunamadı." }, { status: 404 });
  return Response.json({ ok: true, active: parsed.data.active });
}
