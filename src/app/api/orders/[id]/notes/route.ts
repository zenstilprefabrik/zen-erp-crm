import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";

const schema = z.object({ content: z.string().trim().min(1).max(2000) });

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getModuleSession("orders");
  if (!user || user.role === "PRODUCTION") return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  const { id } = await context.params;
  const order = await db.salesOrder.findFirst({ where: { id, tenantId: user.tenantId, ...(isManager(user.role) ? {} : { userId: user.id }) }, select: { id: true } });
  if (!order) return Response.json({ message: "Sipariş bulunamadı veya erişim yetkiniz yok." }, { status: 404 });
  const notes = await db.orderNote.findMany({ where: { tenantId: user.tenantId, orderId: id }, include: { author: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } });
  return Response.json({ notes }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getModuleSession("orders");
  if (!user || user.role === "PRODUCTION") return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  const { id } = await context.params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "Not metnini kontrol edin." }, { status: 400 });
  const order = await db.salesOrder.findFirst({ where: { id, tenantId: user.tenantId, ...(isManager(user.role) ? {} : { userId: user.id }) }, select: { id: true } });
  if (!order) return Response.json({ message: "Sipariş bulunamadı veya erişim yetkiniz yok." }, { status: 404 });
  const note = await db.orderNote.create({ data: { tenantId: user.tenantId, orderId: id, authorId: user.id, content: parsed.data.content }, include: { author: { select: { id: true, name: true } } } });
  return Response.json({ note }, { status: 201 });
}
