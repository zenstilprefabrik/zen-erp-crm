import { z } from "zod";
import { db } from "@/lib/db";
import { getSession, isManager } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";

const schema = z.object({ items: z.array(z.object({ id: z.string(), unitCost: z.coerce.number().min(0).max(1_000_000_000) })).min(1).max(50) });
const canCost = (role: string) => isManager(role) || role === "COSTING";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getSession();
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  if (!canCost(user.role)) return Response.json({ message: "Maliyet bilgilerine erişim yetkiniz yok." }, { status: 403 });
  const { id } = await context.params;
  const order = await db.salesOrder.findFirst({ where: { id, tenantId: user.tenantId }, select: { id: true, number: true, amount: true, workflowStage: true, items: { select: { id: true, name: true, quantity: true, unit: true, unitPrice: true, costPrice: true } } } });
  return order ? Response.json({ order }) : Response.json({ message: "Sipariş bulunamadı." }, { status: 404 });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getSession();
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  if (!canCost(user.role)) return Response.json({ message: "Maliyet bilgisi düzenleme yetkiniz yok." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "Ürün maliyetlerini kontrol edin." }, { status: 400 });
  const { id } = await context.params;
  const order = await db.salesOrder.findFirst({ where: { id, tenantId: user.tenantId }, select: { id: true, amount: true, workflowStage: true, items: { select: { id: true, quantity: true } } } });
  if (!order) return Response.json({ message: "Sipariş bulunamadı." }, { status: 404 });
  if (order.workflowStage !== "MALIYET") return Response.json({ message: "Maliyet kalemleri yalnızca maliyet kontrolü aşamasında düzenlenebilir." }, { status: 409 });
  const requested = new Map(parsed.data.items.map((item) => [item.id, item.unitCost]));
  if (requested.size !== order.items.length || order.items.some((item) => !requested.has(item.id))) return Response.json({ message: "Siparişin tüm ürün kalemleri için maliyet girin." }, { status: 400 });
  const result = await db.$transaction(async (tx) => {
    for (const item of order.items) await tx.salesOrderItem.update({ where: { id: item.id }, data: { costPrice: requested.get(item.id)! } });
    const costTotal = order.items.reduce((sum, item) => sum + item.quantity * requested.get(item.id)!, 0);
    const margin = order.amount ? (order.amount - costTotal) / order.amount * 100 : 0;
    await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "order", entityId: id, action: "COSTS_UPDATED", changes: JSON.stringify({ costTotal, margin }) } });
    return { costTotal, margin };
  });
  return Response.json({ result });
}
