import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";
import path from "node:path";
import { removeSalesDocuments } from "@/lib/sales-document-files";

const schema = z.object({ status: z.enum(["ONAYLANDI", "URETIMDE", "HAZIR", "SEVK_EDILDI", "TAMAMLANDI", "IPTAL"]) });
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getModuleSession("orders");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  if (user.role === "PRODUCTION") return Response.json({ message: "Sipariş durumunu üretim modülünden güncelleyin." }, { status: 403 });
  const { id } = await context.params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "Sipariş durumunu kontrol edin." }, { status: 400 });
  const where = { id, tenantId: user.tenantId, ...(isManager(user.role) || user.role === "PRODUCTION" ? {} : { userId: user.id }) };
  const current = await db.salesOrder.findFirst({ where, include: { production: true } });
  if (!current) return Response.json({ message: "Sipariş bulunamadı veya erişim yetkiniz yok." }, { status: 404 });
  if (parsed.data.status === "URETIMDE") return Response.json({ message: "Üretim durumunu Üretim modülünden güncelleyin." }, { status: 400 });
  if (parsed.data.status === "HAZIR" && current.production?.status !== "TAMAMLANDI") return Response.json({ message: "Sipariş hazır olmadan önce üretimi tamamlayın." }, { status: 409 });
  if (parsed.data.status === "SEVK_EDILDI" && current.status !== "HAZIR") return Response.json({ message: "Sevkiyat için önce siparişi hazır durumuna alın." }, { status: 409 });
  if (parsed.data.status === "TAMAMLANDI" && current.status !== "SEVK_EDILDI") return Response.json({ message: "Siparişi tamamlamak için önce sevk edildi olarak işaretleyin." }, { status: 409 });
  if (parsed.data.status === "IPTAL" && ["SEVK_EDILDI", "TAMAMLANDI"].includes(current.status)) return Response.json({ message: "Sevk edilmiş veya tamamlanmış sipariş iptal edilemez." }, { status: 409 });
  const updated = await db.$transaction(async (tx) => {
    const order = await tx.salesOrder.update({ where: { id }, data: { status: parsed.data.status }, include: { customer: { select: { id: true, name: true, code: true } }, items: { select: { id: true, name: true, description: true, quantity: true, unit: true, unitPrice: true, total: true, productType: true, productSubtype: true, dimensions: true } }, production: true, offer: { select: { id: true, number: true } } } });
    if (parsed.data.status === "IPTAL") await tx.productionJob.updateMany({ where: { orderId: id, tenantId: user.tenantId, status: { not: "TAMAMLANDI" } }, data: { status: "DURDURULDU" } });
    await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "order", entityId: id, action: "STATUS_CHANGED", changes: JSON.stringify({ old: current.status, new: parsed.data.status }) } });
    return order;
  });
  return Response.json({ order: updated });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getModuleSession("orders");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  if (user.role !== "ADMIN") return Response.json({ message: "Sipariş silme yetkisi yalnızca firma yöneticisindedir." }, { status: 403 });
  const { id } = await context.params;
  const order = await db.salesOrder.findFirst({ where: { id, tenantId: user.tenantId }, select: { id: true, number: true, status: true, offerId: true, documents: { select: { storageKey: true } } } });
  if (!order) return Response.json({ message: "Sipariş bulunamadı." }, { status: 404 });

  await db.$transaction(async (tx) => {
    if (order.offerId) await tx.offer.updateMany({ where: { id: order.offerId, tenantId: user.tenantId, linkedOrderId: order.id }, data: { linkedOrderId: null, status: "SUNULDU" } });
    await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "order", entityId: id, action: "DELETED", changes: JSON.stringify({ number: order.number, status: order.status }) } });
    await tx.salesOrder.delete({ where: { id } });
  });

  const root = path.resolve(process.cwd(), "storage", "sales");
  await removeSalesDocuments(order.documents.map(({ storageKey }) => ({ fullPath: path.resolve(root, storageKey) })).filter(({ fullPath }) => fullPath.startsWith(`${root}${path.sep}`)));
  return Response.json({ ok: true });
}
