import { z } from "zod";
import path from "node:path";
import { db } from "@/lib/db";
import { getModuleSession } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";
import { removeSalesDocuments, storeSalesDocuments } from "@/lib/sales-document-files";

const itemSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2).max(180),
  quantity: z.coerce.number().positive().max(1_000_000),
  unit: z.string().trim().min(1).max(30),
  unitPrice: z.coerce.number().min(0).max(1_000_000_000),
  productType: z.enum(["CONTAINER", "PREFABRIC", "STEEL_HOUSE", "CITY_FURNITURE", "HEAVY_STEEL", "MATERIAL"]),
  productSubtype: z.string().max(80).optional(),
  dimensions: z.string().max(300).optional(),
});

const payloadSchema = z.object({
  items: z.array(itemSchema).min(1).max(50),
  removeDocumentIds: z.array(z.string()).max(100).default([]),
  documentTypes: z.array(z.enum(["SOZLESME", "TEKNIK_OZELLIK", "DETAY_FORMU", "DWG", "DEKONT", "DIGER"])).max(10).default([]),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getModuleSession("orders");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  if (user.role !== "SALES") return Response.json({ message: "Sipariş revizyonunu yalnızca siparişi oluşturan satış temsilcisi yapabilir." }, { status: 403 });

  const { id } = await context.params;
  const form = await request.formData().catch(() => null);
  if (!form) return Response.json({ message: "Revizyon bilgileri okunamadı." }, { status: 400 });
  let payload: unknown = null;
  try { payload = JSON.parse(String(form.get("payload") || "null")); } catch { /* invalid form payload */ }
  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) return Response.json({ message: "Sipariş kalemlerini ve evrakları kontrol edin." }, { status: 400 });

  const order = await db.salesOrder.findFirst({
    where: { id, tenantId: user.tenantId, userId: user.id, workflowStage: "SATIS_DUZELTME" },
    select: { id: true, number: true, customerId: true, amount: true, requiredAdvanceAmount: true, items: { select: { id: true } }, documents: { select: { id: true, storageKey: true } } },
  });
  if (!order) return Response.json({ message: "Yalnızca satış düzeltmesine geri gönderilmiş kendi siparişinizi revize edebilirsiniz." }, { status: 403 });

  const ids = parsed.data.items.map((item) => item.id).filter((value): value is string => Boolean(value));
  if (new Set(ids).size !== ids.length || ids.some((itemId) => !order.items.some((item) => item.id === itemId))) {
    return Response.json({ message: "Sipariş kalemleri güncel değil. Sayfayı yenileyip tekrar deneyin." }, { status: 409 });
  }
  if (parsed.data.removeDocumentIds.some((documentId) => !order.documents.some((document) => document.id === documentId))) {
    return Response.json({ message: "Silinecek evrak siparişe ait değil veya artık mevcut değil." }, { status: 400 });
  }

  const files = form.getAll("files").filter((entry): entry is File => entry instanceof File && entry.size > 0);
  if (files.length > 10 || files.length !== parsed.data.documentTypes.length) return Response.json({ message: "Evrak türlerini ve dosyaları kontrol edin; tek seferde en fazla 10 dosya eklenebilir." }, { status: 400 });
  const amount = parsed.data.items.reduce((sum, item) => sum + Math.round(item.quantity * item.unitPrice * 100) / 100, 0);
  if (amount <= 0) return Response.json({ message: "Sipariş toplamı sıfırdan büyük olmalıdır." }, { status: 400 });
  if (amount < order.requiredAdvanceAmount) return Response.json({ message: "Yeni sipariş toplamı, alınması gereken avans tutarından düşük olamaz." }, { status: 409 });

  let stored: Awaited<ReturnType<typeof storeSalesDocuments>> = [];
  try {
    stored = await storeSalesDocuments(files.map((file, index) => ({ file, documentType: parsed.data.documentTypes[index] })), user.tenantId);
    const updated = await db.$transaction(async (tx) => {
      const paid = await tx.orderPayment.aggregate({ where: { tenantId: user.tenantId, orderId: order.id }, _sum: { amount: true } });
      if ((paid._sum.amount || 0) > amount) throw new Error("PAID_EXCEEDS_AMOUNT");

      const keptIds = ids;
      await tx.salesOrderItem.deleteMany({ where: { orderId: order.id, ...(keptIds.length ? { id: { notIn: keptIds } } : {}) } });
      for (const item of parsed.data.items) {
        const data = {
          name: item.name,
          quantity: item.quantity,
          unit: item.unit,
          unitPrice: item.unitPrice,
          total: Math.round(item.quantity * item.unitPrice * 100) / 100,
          productType: item.productType,
          productSubtype: item.productSubtype || null,
          dimensions: item.dimensions || null,
        };
        if (item.id) await tx.salesOrderItem.update({ where: { id: item.id, orderId: order.id }, data });
        else await tx.salesOrderItem.create({ data: { ...data, orderId: order.id } });
      }
      if (parsed.data.removeDocumentIds.length) await tx.salesDocument.deleteMany({ where: { id: { in: parsed.data.removeDocumentIds }, tenantId: user.tenantId, orderId: order.id } });
      if (stored.length) await tx.salesDocument.createMany({ data: stored.map((document) => ({ documentType: document.documentType, originalName: document.originalName, storageKey: document.storageKey, mimeType: document.mimeType, size: document.size, tenantId: user.tenantId, customerId: order.customerId, userId: user.id, orderId: order.id })) });
      await tx.salesOrder.update({ where: { id: order.id }, data: { amount } });
      await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "order", entityId: order.id, action: "SALES_REVISION", changes: JSON.stringify({ itemCount: parsed.data.items.length, addedDocumentCount: stored.length, removedDocumentCount: parsed.data.removeDocumentIds.length, amount }) } });
      return tx.salesOrder.findUniqueOrThrow({ where: { id: order.id }, include: { items: true, documents: { select: { id: true, documentType: true, originalName: true, mimeType: true, size: true, createdAt: true } } } });
    });

    const root = path.resolve(process.cwd(), "storage", "sales");
    const removedFiles = order.documents.filter((document) => parsed.data.removeDocumentIds.includes(document.id)).map(({ storageKey }) => ({ fullPath: path.resolve(root, storageKey) })).filter(({ fullPath }) => fullPath.startsWith(`${root}${path.sep}`));
    await removeSalesDocuments(removedFiles);
    return Response.json({ order: updated });
  } catch (error) {
    await removeSalesDocuments(stored);
    if (error instanceof Error && error.message === "PAID_EXCEEDS_AMOUNT") return Response.json({ message: "Yeni sipariş toplamı, alınmış ödeme tutarından düşük olamaz." }, { status: 409 });
    if (error instanceof Error && error.message.startsWith("Tek seferde") || error instanceof Error && error.message.includes("dosya") || error instanceof Error && error.message.includes("uzantı")) return Response.json({ message: error.message }, { status: 400 });
    console.error("Order revision failed", error);
    return Response.json({ message: "Sipariş revizyonu kaydedilemedi." }, { status: 500 });
  }
}
