import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";
import { parseTRDate } from "@/lib/dates";
import path from "node:path";
import { removePurchaseRequestFiles } from "@/lib/purchase-request-files";

const schema = z.object({
  status: z.enum(["CANCELLED", "REVIEWING", "ORDERED", "RECEIVED", "REJECTED"]).optional(),
  supplierName: z.string().trim().max(180).optional(),
  orderDate: z.string().optional(),
  expectedDeliveryAt: z.string().optional(),
  purchasingNote: z.string().trim().max(2000).optional(),
});
const canManage = (role: string) => role === "ADMIN" || role === "PURCHASING";
const statusLabels: Record<string, string> = { PENDING: "Yeni talep", REVIEWING: "İnceleniyor", ORDERED: "Sipariş verildi", RECEIVED: "Teslim alındı", REJECTED: "Reddedildi", CANCELLED: "İptal edildi" };

function optionalDate(value: string | undefined, previous: Date | null): Date | null {
  if (value === undefined) return previous;
  if (!value) return null;
  return parseTRDate(value);
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getModuleSession("purchase-requests");
  if (!user) return Response.json({ message: "Sipariş talepleri modülüne erişiminiz yok." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "Sipariş talebi bilgilerini kontrol edin." }, { status: 400 });
  const { id } = await context.params;
  const before = await db.purchaseRequest.findFirst({ where: { id, tenantId: user.tenantId } });
  if (!before) return Response.json({ message: "Sipariş talebi bulunamadı." }, { status: 404 });

  if (!canManage(user.role)) {
    if (before.requesterId !== user.id) return Response.json({ message: "Bu sipariş talebine erişiminiz yok." }, { status: 404 });
    if (parsed.data.status === "RECEIVED" && Object.keys(parsed.data).every((key) => key === "status")) {
      if (!["PENDING", "REVIEWING", "ORDERED"].includes(before.status)) return Response.json({ message: "Yalnızca açık talebinizi kapatabilirsiniz." }, { status: 409 });
      const purchasers = await db.user.findMany({ where: { tenantId: user.tenantId, active: true, role: { in: ["PURCHASING", "ADMIN"] }, id: { not: user.id } }, select: { id: true } });
      await db.$transaction(async (tx) => {
        const result = await tx.purchaseRequest.update({ where: { id }, data: { status: "RECEIVED", receivedAt: new Date() } });
        await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "purchase-request", entityId: id, action: "RECEIVED", changes: JSON.stringify({ old: { status: before.status }, new: { status: result.status, receivedAt: result.receivedAt } }) } });
        if (purchasers.length) await tx.notification.createMany({ data: purchasers.map((recipient) => ({ tenantId: user.tenantId, userId: recipient.id, title: "Malzeme talebi kapatıldı", message: `${user.name}, ${before.materialName} talebinin karşılandığını bildirdi ve talebi kapattı.`, kind: "PURCHASE_REQUEST_UPDATED", dedupeKey: `purchase-request:requester-closed:${id}:${recipient.id}` })) });
      });
      return Response.json({ updated: true, status: "RECEIVED" });
    }
    if (parsed.data.status !== "CANCELLED" || Object.keys(parsed.data).some((key) => key !== "status")) return Response.json({ message: "Yalnızca bekleyen kendi talebinizi iptal edebilirsiniz." }, { status: 403 });
    if (before.status !== "PENDING") return Response.json({ message: "Sipariş süreci başlamış talep iptal edilemez." }, { status: 409 });
    const purchasers = await db.user.findMany({ where: { tenantId: user.tenantId, active: true, role: { in: ["PURCHASING", "ADMIN"] } }, select: { id: true } });
    await db.$transaction(async (tx) => {
      await tx.purchaseRequest.update({ where: { id }, data: { status: "CANCELLED" } });
      await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "purchase-request", entityId: id, action: "CANCELLED" } });
      if (purchasers.length) await tx.notification.createMany({ data: purchasers.map((recipient) => ({ tenantId: user.tenantId, userId: recipient.id, title: "Malzeme talebi iptal edildi", message: `${before.materialName} talebini ${user.name} iptal etti.`, kind: "PURCHASE_REQUEST_CANCELLED", dedupeKey: `purchase-request:cancelled:${id}:${recipient.id}` })) });
    });
    return Response.json({ updated: true, status: "CANCELLED" });
  }

  const data = parsed.data;
  const nextStatus = data.status || before.status;
  const terminal = ["RECEIVED", "REJECTED", "CANCELLED"].includes(before.status);
  if (terminal && nextStatus !== before.status) return Response.json({ message: "Tamamlanmış veya kapatılmış talebin durumu değiştirilemez." }, { status: 409 });
  if (data.status === "RECEIVED" && !["PENDING", "REVIEWING", "ORDERED"].includes(before.status)) return Response.json({ message: "Yalnızca açık bir talep kapatılabilir." }, { status: 409 });
  if (data.status === "ORDERED" && !["PENDING", "REVIEWING", "ORDERED"].includes(before.status)) return Response.json({ message: "Bu talep sipariş aşamasına geçirilemez." }, { status: 409 });
  if (data.status === "REVIEWING" && before.status !== "PENDING") return Response.json({ message: "Yalnızca yeni talep incelemeye alınabilir." }, { status: 409 });
  if (data.status === "REJECTED" && !["PENDING", "REVIEWING"].includes(before.status)) return Response.json({ message: "Bu talep reddedilemez." }, { status: 409 });

  let orderDate: Date | null;
  let expectedDeliveryAt: Date | null;
  try {
    orderDate = optionalDate(data.orderDate, before.orderDate);
    expectedDeliveryAt = optionalDate(data.expectedDeliveryAt, before.expectedDeliveryAt);
  } catch { return Response.json({ message: "Sipariş ve beklenen teslim tarihlerini kontrol edin." }, { status: 400 }); }
  const supplierName = data.supplierName === undefined ? before.supplierName : data.supplierName.trim() || null;
  const purchasingNote = data.purchasingNote === undefined ? before.purchasingNote : data.purchasingNote.trim() || null;
  if (nextStatus === "ORDERED" && (!supplierName || !orderDate || !expectedDeliveryAt)) return Response.json({ message: "Sipariş verildi durumunda tedarikçi, sipariş tarihi ve beklenen teslim tarihi zorunludur." }, { status: 400 });
  if (nextStatus === "REJECTED" && !purchasingNote) return Response.json({ message: "Talebi reddederken kısa bir açıklama girin." }, { status: 400 });

  const updated = await db.$transaction(async (tx) => {
    const result = await tx.purchaseRequest.update({
      where: { id },
      data: { status: nextStatus, supplierName, orderDate, expectedDeliveryAt, purchasingNote, ...(data.status === "RECEIVED" ? { receivedAt: new Date() } : {}) },
    });
    await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "purchase-request", entityId: id, action: nextStatus === before.status ? "UPDATED" : nextStatus, changes: JSON.stringify({ old: { status: before.status, supplierName: before.supplierName, orderDate: before.orderDate, expectedDeliveryAt: before.expectedDeliveryAt }, new: { status: result.status, supplierName: result.supplierName, orderDate: result.orderDate, expectedDeliveryAt: result.expectedDeliveryAt } }) } });
    if (nextStatus !== before.status || data.supplierName !== undefined || data.orderDate !== undefined || data.expectedDeliveryAt !== undefined || data.purchasingNote !== undefined) await tx.notification.create({
      data: {
        tenantId: user.tenantId,
        userId: before.requesterId,
        title: `Sipariş talebiniz: ${statusLabels[nextStatus] || "güncellendi"}`,
        message: `${before.materialName}${result.supplierName ? ` · Tedarikçi: ${result.supplierName}` : ""}${result.expectedDeliveryAt ? ` · Beklenen teslim: ${result.expectedDeliveryAt.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })}` : ""}${result.receivedAt ? ` · Teslim alındı: ${result.receivedAt.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })}` : ""}${result.purchasingNote ? ` · ${result.purchasingNote}` : ""}`,
        kind: "PURCHASE_REQUEST_UPDATED",
        dedupeKey: `purchase-request:update:${id}:${result.updatedAt.toISOString()}:${before.requesterId}`,
      },
    });
    return result;
  });
  return Response.json({ request: updated });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getModuleSession("purchase-requests");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  if (user.role !== "ADMIN") return Response.json({ message: "Malzeme talebi silme yetkisi yalnızca firma yöneticisindedir." }, { status: 403 });
  const { id } = await context.params;
  const purchaseRequest = await db.purchaseRequest.findFirst({ where: { id, tenantId: user.tenantId }, select: { id: true, materialName: true, files: { select: { storageKey: true } } } });
  if (!purchaseRequest) return Response.json({ message: "Malzeme talebi bulunamadı." }, { status: 404 });

  await db.$transaction(async (tx) => {
    await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "purchase-request", entityId: id, action: "DELETED", changes: JSON.stringify({ materialName: purchaseRequest.materialName }) } });
    await tx.purchaseRequest.delete({ where: { id } });
  });
  const root = path.resolve(process.cwd(), "storage", "purchase-requests");
  await removePurchaseRequestFiles(purchaseRequest.files.map(({ storageKey }) => ({ fullPath: path.resolve(root, storageKey) })).filter(({ fullPath }) => fullPath.startsWith(`${root}${path.sep}`)));
  return Response.json({ ok: true });
}
