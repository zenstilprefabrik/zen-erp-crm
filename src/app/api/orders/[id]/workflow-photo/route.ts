import { db } from "@/lib/db";
import { getSession, isManager } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";
import { removeSalesDocuments, storeSalesDocuments } from "@/lib/sales-document-files";
import { notifyWorkflowByEmail } from "@/lib/tenant-mail";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getSession();
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ message: "Bir JPG fotoğrafı seçin." }, { status: 400 });
  if (!/\.jpe?g$/i.test(file.name)) return Response.json({ message: "Yalnızca JPG veya JPEG fotoğraf yükleyebilirsiniz." }, { status: 400 });
  const { id } = await context.params;
  const order = await db.salesOrder.findFirst({ where: { id, tenantId: user.tenantId }, select: { id: true, number: true, userId: true, customerId: true, workflowStage: true, items: { select: { productType: true } } } });
  if (!order) return Response.json({ message: "Sipariş bulunamadı." }, { status: 404 });
  const concretePhoto = order.workflowStage === "BETON_FOTO";
  const qualityPhoto = ["KALITE_KONTROL", "SAHA_KALITE_KONTROL"].includes(order.workflowStage);
  if (concretePhoto && (order.userId !== user.id && !isManager(user.role) || !order.items.some((item) => item.productType === "PREFABRIC"))) return Response.json({ message: "Bu fotoğrafı yükleme yetkiniz yok." }, { status: 403 });
  if (qualityPhoto && !["QUALITY", "ADMIN", "MANAGER", "DEPARTMENT_MANAGER"].includes(user.role)) return Response.json({ message: "Kalite fotoğrafı yükleme yetkiniz yok." }, { status: 403 });
  if (!concretePhoto && !qualityPhoto) return Response.json({ message: "Sipariş şu anda fotoğraf kabul etmiyor." }, { status: 409 });
  let stored: Awaited<ReturnType<typeof storeSalesDocuments>> = [];
  try {
    stored = await storeSalesDocuments([{ file, documentType: concretePhoto ? "BETON_FOTO" : "KALITE_KONTROL_FOTO" }], user.tenantId);
    const { fullPath: _fullPath, ...doc } = stored[0];
    await db.$transaction(async (tx) => {
      await tx.salesDocument.create({ data: { ...doc, tenantId: user.tenantId, customerId: order.customerId, orderId: order.id, userId: user.id } });
      if (concretePhoto) {
        await tx.salesOrder.update({ where: { id }, data: { workflowStage: "URETIM_SIRASI" } });
        await tx.orderWorkflowEvent.create({ data: { tenantId: user.tenantId, orderId: id, actorId: user.id, fromStage: "BETON_FOTO", toStage: "URETIM_SIRASI", note: "Beton fotoğrafı yüklendi; üretim sırasına alındı." } });
        const recipients = await tx.user.findMany({ where: { tenantId: user.tenantId, active: true, role: "PRODUCTION" }, select: { id: true } });
        for (const recipient of recipients) await tx.notification.create({ data: { tenantId: user.tenantId, userId: recipient.id, title: "Üretim sırası bekliyor", message: `${order.number} siparişinin beton fotoğrafı yüklendi.`, kind: "ORDER_WORKFLOW", dedupeKey: `concrete-photo:${id}:${recipient.id}` } });
      }
      await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "order", entityId: id, action: concretePhoto ? "CONCRETE_PHOTO_UPLOADED" : "QUALITY_PHOTO_UPLOADED", changes: JSON.stringify({ documentId: doc.storageKey }) } });
    });
    if (concretePhoto) await notifyWorkflowByEmail(user.tenantId, order.number, "Üretim Sırası", ["PRODUCTION"]);
    return Response.json({ message: concretePhoto ? "Beton fotoğrafı yüklendi; sipariş üretim sırasına alındı." : "Kalite kontrol fotoğrafı yüklendi." }, { status: 201 });
  } catch {
    await removeSalesDocuments(stored);
    return Response.json({ message: "Fotoğraf kaydedilemedi." }, { status: 500 });
  }
}
