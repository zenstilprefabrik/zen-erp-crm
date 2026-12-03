import { z } from "zod";
import { db } from "@/lib/db";
import { getSession, isManager } from "@/lib/auth";
import { parseTRDate } from "@/lib/dates";
import { originAllowed } from "@/lib/http-security";

const schema = z.object({ kind: z.enum(["ADVANCE", "BALANCE"]), amount: z.coerce.number().positive().max(1_000_000_000), method: z.string().trim().min(2).max(80), paidAt: z.string().min(1), note: z.string().trim().max(1000).optional() });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getSession();
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  if (!isManager(user.role) && user.role !== "ACCOUNTING") return Response.json({ message: "Ödeme kaydı ekleme yetkiniz bulunmuyor." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "Ödeme bilgilerini kontrol edin." }, { status: 400 });
  const { id } = await context.params;
  const order = await db.salesOrder.findFirst({ where: { id, tenantId: user.tenantId }, select: { id: true, amount: true, customerAdvanceAmount: true } });
  if (!order) return Response.json({ message: "Sipariş bulunamadı." }, { status: 404 });
  let paidAt: Date;
  try { paidAt = parseTRDate(parsed.data.paidAt); } catch { return Response.json({ message: "Ödeme tarihini kontrol edin." }, { status: 400 }); }
  const totalPaid = await db.orderPayment.aggregate({ where: { tenantId: user.tenantId, orderId: id }, _sum: { amount: true } });
  if ((totalPaid._sum.amount || 0) + parsed.data.amount > order.amount) return Response.json({ message: "Ödeme toplamı sipariş tutarını aşamaz." }, { status: 409 });
  const payment = await db.$transaction(async (tx) => {
    const created = await tx.orderPayment.create({ data: { tenantId: user.tenantId, orderId: id, userId: user.id, kind: parsed.data.kind, amount: parsed.data.amount, method: parsed.data.method, paidAt, note: parsed.data.note?.trim() || null }, include: { user: { select: { name: true } } } });
    const advances = await tx.orderPayment.aggregate({ where: { tenantId: user.tenantId, orderId: id, kind: "ADVANCE" }, _sum: { amount: true } });
    await tx.salesOrder.update({ where: { id }, data: { customerAdvanceAmount: advances._sum.amount || 0 } });
    await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "order", entityId: id, action: "PAYMENT_RECORDED", changes: JSON.stringify({ kind: created.kind, amount: created.amount, method: created.method, paidAt: created.paidAt }) } });
    return created;
  });
  return Response.json({ payment }, { status: 201 });
}
