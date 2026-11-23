import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";
import { parseTRDate } from "@/lib/dates";
import { originAllowed } from "@/lib/http-security";
import { removeSalesDocuments, storeSalesDocuments } from "@/lib/sales-document-files";

const orderDocumentTypes = ["SOZLESME", "TEKNIK_OZELLIK", "DETAY_FORMU", "DWG", "DEKONT", "DIGER"] as const;
const documentSummary = { select: { id: true, documentType: true, originalName: true, mimeType: true, size: true, createdAt: true } } as const;

const itemSchema = z.object({
  name: z.string().trim().min(2).max(180),
  description: z.string().trim().max(1000).optional(),
  quantity: z.coerce.number().positive().max(1_000_000),
  unit: z.string().trim().min(1).max(30).default("Adet"),
  unitPrice: z.coerce.number().min(0).max(1_000_000_000),
});
const schema = z.object({
  customerId: z.string().optional(),
  offerId: z.string().optional(),
  orderType: z.enum(["F", "S", "MA", "M"]).default("F"),
  orderDate: z.string().min(1).optional(),
  dueDate: z.string().optional(),
  notes: z.string().trim().max(3000).optional(),
  items: z.array(itemSchema).min(1).max(50).optional(),
}).refine((data) => Boolean(data.offerId || data.customerId), { message: "Müşteri seçin." });

export async function GET(request: Request) {
  const user = await getModuleSession("orders");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  const status = new URL(request.url).searchParams.get("status");
  const visibility = isManager(user.role)
    ? { tenantId: user.tenantId }
    : { tenantId: user.tenantId, customer: { ownerId: user.id } };
  const where = { ...visibility, ...(status ? { status } : {}) };
  const [orders, total] = await Promise.all([
    db.salesOrder.findMany({ where, include: { customer: { select: { id: true, name: true, code: true } }, user: { select: { name: true } }, items: true, documents: documentSummary, offer: { select: { id: true, number: true } }, production: { select: { id: true, number: true, status: true, plannedEndAt: true } } }, orderBy: { orderDate: "desc" }, take: 200 }),
    db.salesOrder.count({ where }),
  ]);
  return Response.json({ orders, total });
}

export async function POST(request: Request) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getModuleSession("orders");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  let payload: unknown;
  let uploads: File[] = [];
  let uploadTypes: string[] = [];
  try {
    if (request.headers.get("content-type")?.includes("multipart/form-data")) {
      const form = await request.formData();
      const rawPayload = form.get("payload");
      if (typeof rawPayload !== "string") return Response.json({ message: "Sipariş bilgileri eksik." }, { status: 400 });
      payload = JSON.parse(rawPayload);
      uploads = form.getAll("files").filter((entry): entry is File => entry instanceof File && entry.size > 0);
      uploadTypes = form.getAll("documentTypes").filter((entry): entry is string => typeof entry === "string");
    } else {
      payload = await request.json();
    }
  } catch {
    return Response.json({ message: "Sipariş bilgileri okunamadı." }, { status: 400 });
  }
  if (uploads.length !== uploadTypes.length || uploadTypes.some((type) => !orderDocumentTypes.includes(type as typeof orderDocumentTypes[number]))) {
    return Response.json({ message: "Her evrak için geçerli bir evrak tipi seçin." }, { status: 400 });
  }
  if (uploads.length < 1) return Response.json({ message: "Sipariş oluşturmak için en az bir evrak dosyası ekleyin." }, { status: 400 });
  const parsed = schema.safeParse(payload);
  if (!parsed.success) return Response.json({ message: "Sipariş bilgilerini kontrol edin." }, { status: 400 });
  const data = parsed.data;

  const offer = data.offerId ? await db.offer.findFirst({
    where: { id: data.offerId, tenantId: user.tenantId, ...(isManager(user.role) ? {} : { customer: { ownerId: user.id } }) },
    include: { customer: { select: { id: true, ownerId: true } }, items: true },
  }) : null;
  if (data.offerId && !offer) return Response.json({ message: "Teklif bulunamadı veya erişim yetkiniz yok." }, { status: 404 });
  if (offer && ["IPTAL", "OLUMSUZ", "SIPARISE_DONDU"].includes(offer.status)) return Response.json({ message: "İptal edilmiş, olumsuz sonuçlanmış veya daha önce siparişe dönüştürülmüş teklif tekrar kullanılamaz." }, { status: 409 });
  if (offer && offer.linkedOrderId) return Response.json({ message: "Bu teklif daha önce siparişe dönüştürülmüş." }, { status: 409 });

  const customerId = offer?.customerId || data.customerId;
  const customer = customerId ? await db.customer.findFirst({
    where: { id: customerId, tenantId: user.tenantId, archivedAt: null, ...(isManager(user.role) ? {} : { ownerId: user.id }) },
    select: { id: true },
  }) : null;
  if (!customer) return Response.json({ message: "Müşteri bulunamadı veya erişim yetkiniz yok." }, { status: 404 });

  let orderDate: Date; let dueDate: Date | null = null;
  try {
    orderDate = data.orderDate ? parseTRDate(data.orderDate) : new Date();
    if (data.dueDate) dueDate = parseTRDate(data.dueDate);
  } catch { return Response.json({ message: "Sipariş tarihlerini kontrol edin." }, { status: 400 }); }
  const items = data.items
    ? data.items.map((item) => ({ ...item, description: item.description || null, total: Math.round(item.quantity * item.unitPrice * 100) / 100 }))
    : offer
      ? (offer.items.length ? offer.items.map(({ name, description, quantity, unit, unitPrice, total }) => ({ name, description, quantity, unit, unitPrice, total })) : [{ name: offer.subject, description: offer.details, quantity: 1, unit: "Adet", unitPrice: offer.amount, total: offer.amount }])
      : [];
  const amount = Math.round(items.reduce((sum, item) => sum + item.total, 0) * 100) / 100;
  if (amount <= 0) return Response.json({ message: "Sipariş toplamı sıfırdan büyük olmalıdır." }, { status: 400 });

  let stored: Awaited<ReturnType<typeof storeSalesDocuments>> = [];
  try {
    stored = await storeSalesDocuments(uploads.map((file, index) => ({ file, documentType: uploadTypes[index] })), user.tenantId);
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "Sipariş evrakları yüklenemedi." }, { status: 400 });
  }

  try {
    const order = await db.$transaction(async (tx) => {
      const year = orderDate.getFullYear();
      const [orderCount, jobCount] = await Promise.all([
        tx.salesOrder.count({ where: { tenantId: user.tenantId, number: { startsWith: `SIP-${year}-` } } }),
        tx.productionJob.count({ where: { tenantId: user.tenantId, number: { startsWith: `URT-${year}-` } } }),
      ]);
      const created = await tx.salesOrder.create({
        data: {
          tenantId: user.tenantId, customerId: customer.id, userId: user.id, offerId: offer?.id || null,
          number: `SIP-${year}-${String(orderCount + 1).padStart(4, "0")}`, orderDate, dueDate,
          status: "ONAYLANDI", orderType: data.orderType, notes: data.notes?.trim() || null, amount, currency: offer?.currency || "TRY",
          items: { create: items },
          documents: { create: stored.map(({ fullPath: _fullPath, ...document }) => ({ ...document, tenantId: user.tenantId, customerId: customer.id, userId: user.id })) },
          production: { create: { tenantId: user.tenantId, number: `URT-${year}-${String(jobCount + 1).padStart(4, "0")}`, status: "PLANLANDI" } },
        },
        include: { customer: { select: { id: true, name: true, code: true } }, items: true, documents: documentSummary, production: true, offer: { select: { id: true, number: true } } },
      });
      await tx.customer.update({ where: { id: customer.id }, data: { status: "SIPARIS_VERILDI" } });
      if (offer) await tx.offer.update({ where: { id: offer.id }, data: { status: "SIPARISE_DONDU", linkedOrderId: created.id } });
      await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "order", entityId: created.id, action: "CREATED", changes: JSON.stringify({ number: created.number, amount, orderType: data.orderType, documentCount: stored.length, sourceOfferId: offer?.id || null }) } });
      await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "customer", entityId: customer.id, action: "ORDER_CREATED", changes: JSON.stringify({ orderId: created.id, number: created.number, amount }) } });
      return created;
    });
    return Response.json({ order }, { status: 201 });
  } catch (error) {
    await removeSalesDocuments(stored);
    console.error("Order creation failed", error);
    return Response.json({ message: "Sipariş kaydedilemedi. Aynı müşteri veya teklif için tekrar deneyin." }, { status: 409 });
  }
}
