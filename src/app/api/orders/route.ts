import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession, getSession, isManager } from "@/lib/auth";
import { parseTRDate } from "@/lib/dates";
import { originAllowed } from "@/lib/http-security";
import { removeSalesDocuments, storeSalesDocuments } from "@/lib/sales-document-files";
import { productionTaskTemplates, fieldTaskTemplates } from "@/lib/order-workflow";
import { canActOnWorkflow, orderWorkflowStages } from "@/lib/order-workflow";
import { notifyWorkflowByEmail } from "@/lib/tenant-mail";

const orderDocumentTypes = ["SOZLESME", "TEKNIK_OZELLIK", "DETAY_FORMU", "DWG", "DEKONT", "DIGER"] as const;
const documentSummary = { select: { id: true, documentType: true, originalName: true, mimeType: true, size: true, createdAt: true } } as const;

const itemSchema = z.object({
  name: z.string().trim().min(2).max(180),
  description: z.string().trim().max(1000).optional(),
  quantity: z.coerce.number().positive().max(1_000_000),
  unit: z.string().trim().min(1).max(30).default("Adet"),
  unitPrice: z.coerce.number().min(0).max(1_000_000_000),
  productType: z.enum(["CONTAINER", "PREFABRIC", "STEEL_HOUSE", "CITY_FURNITURE", "HEAVY_STEEL", "MATERIAL"]),
  productSubtype: z.string().max(80).optional(),
  dimensions: z.string().max(300).optional(),
});
const schema = z.object({
  customerId: z.string().optional(),
  offerId: z.string().optional(),
  orderType: z.enum(["F", "S", "MA", "M"]).default("F"),
  orderDate: z.string().min(1).optional(),
  dueDate: z.string().optional(),
  notes: z.string().trim().max(3000).optional(),
  customerAdvanceAmount: z.coerce.number().min(0).max(1_000_000_000).default(0),
  requiredAdvanceAmount: z.coerce.number().min(0).max(1_000_000_000).default(0),
  advanceMethod: z.string().trim().max(80).default("Banka havalesi"),
  advancePaidAt: z.string().optional(),
  freightResponsibility: z.enum(["COMPANY", "CUSTOMER"]).default("CUSTOMER"),
  items: z.array(itemSchema).min(1).max(50).optional(),
}).refine((data) => Boolean(data.offerId || data.customerId), { message: "Müşteri seçin." });

export async function GET(request: Request) {
  const user = await getSession();
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const status = params.get("status");
  const stage = params.get("workflow");
  const workflowStage = stage && orderWorkflowStages.includes(stage as typeof orderWorkflowStages[number]) ? stage : null;
  const roleStages: Record<string, string[]> = { TECHNICAL_OFFICE: ["TEKNIK_OFIS", "IADE_DUZELTME"], COSTING: ["MALIYET"], ACCOUNTING: ["MUHASEBE_AVANS", "MUHASEBE_KALAN"], PURCHASING: ["SATINALMA", "MALZEME_BEKLENIYOR", "MALZEME_TESLIM"], QUALITY: ["KALITE_KONTROL", "SAHA_KALITE_KONTROL"], ASSEMBLY: ["MONTAJ_HAZIRLIK", "SAHA_MONTAJ"], SHIPPING: ["SEVK", "MUSTERI_ARACI_YUKLENDI"], SALES: ["SATIS_SEVK", "BETON_FOTO", "SATIS_DUZELTME", "MUSTERI_ARACI_BEKLENIYOR"], PRODUCTION: ["URETIM_SIRASI", "URETIM"], DEPARTMENT_MANAGER: [...orderWorkflowStages] };
  const isWorkflowRole = workflowStage ? canActOnWorkflow(user.role, workflowStage as typeof orderWorkflowStages[number]) : Boolean(roleStages[user.role]?.length);
  if (!user.modules?.includes("orders") && !isWorkflowRole && user.role !== "ADMIN" && user.role !== "MANAGER") return Response.json({ message: "Bu modüle erişiminiz yok." }, { status: 403 });
  const stageConstraint = workflowStage ? { workflowStage } : !user.modules?.includes("orders") && roleStages[user.role] ? { workflowStage: { in: roleStages[user.role] } } : {};
  const visibility = isManager(user.role) || user.role === "PRODUCTION" || user.role === "PRODUCTION_WORKER" || user.role === "DEPARTMENT_MANAGER" || (isWorkflowRole && user.role !== "SALES")
    ? { tenantId: user.tenantId }
    : { tenantId: user.tenantId, userId: user.id };
  const where = { ...visibility, ...(status ? { status } : {}), ...stageConstraint };
  if (user.role === "PRODUCTION") {
    const orders = await db.salesOrder.findMany({ where, select: { id: true, userId: true, number: true, orderDate: true, dueDate: true, status: true, workflowStage: true, orderType: true, items: { select: { id: true, name: true, description: true, quantity: true, unit: true } }, production: { select: { id: true, number: true, status: true, plannedEndAt: true } } }, orderBy: { orderDate: "desc" }, take: 200 });
    return Response.json({ orders, total: orders.length }, { headers: { "Cache-Control": "private, no-store" } });
  }
  const sensitiveOperations = ["PRODUCTION", "PRODUCTION_WORKER", "QUALITY", "ASSEMBLY", "SHIPPING", "SITE_CHIEF", "TECHNICAL_OFFICE"].includes(user.role);
  if (sensitiveOperations) {
    const [orders, total] = await Promise.all([
      db.salesOrder.findMany({ where, select: { id: true, userId: true, number: true, orderDate: true, dueDate: true, status: true, workflowStage: true, orderType: true, freightResponsibility: true, notes: true, items: { select: { id: true, name: true, description: true, quantity: true, unit: true, productType: true, productSubtype: true, dimensions: true } }, documents: documentSummary, production: { select: { id: true, number: true, status: true, plannedEndAt: true } }, workflowEvents: { orderBy: { createdAt: "desc" }, take: 8, include: { actor: { select: { name: true } } } } }, orderBy: { orderDate: "desc" }, take: 200 }),
      db.salesOrder.count({ where }),
    ]);
    return Response.json({ orders, total }, { headers: { "Cache-Control": "private, no-store" } });
  }
  const canViewCosts = ["ADMIN", "MANAGER", "COSTING"].includes(user.role);
  const canViewPayments = ["ADMIN", "MANAGER", "ACCOUNTING", "PURCHASING"].includes(user.role);
  const paymentInclude = canViewPayments ? { payments: { orderBy: { paidAt: "desc" as const }, include: { user: { select: { name: true } } } } } : {};
  const [orders, total] = await Promise.all([
    db.salesOrder.findMany({ where, include: { customer: { select: { id: true, name: true, code: true } }, user: { select: { name: true } }, items: canViewCosts ? true : { select: { id: true, name: true, description: true, quantity: true, unit: true, unitPrice: true, total: true, productType: true, productSubtype: true, dimensions: true } }, documents: documentSummary, offer: { select: { id: true, number: true } }, production: { select: { id: true, number: true, status: true, plannedEndAt: true } }, workflowEvents: { orderBy: { createdAt: "desc" }, take: 8, include: { actor: { select: { name: true } } } }, ...paymentInclude }, orderBy: { orderDate: "desc" }, take: 200 }),
    db.salesOrder.count({ where }),
  ]);
  const visibleOrders = canViewPayments ? orders : orders.map(({ customerAdvanceAmount: _advance, requiredAdvanceAmount: _required, payments: _payments, ...order }) => order);
  return Response.json({ orders: visibleOrders, total });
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
  let advancePaidAt: Date | null = null;
  try {
    orderDate = data.orderDate ? parseTRDate(data.orderDate) : new Date();
    if (data.dueDate) dueDate = parseTRDate(data.dueDate);
    if (data.customerAdvanceAmount > 0) advancePaidAt = data.advancePaidAt ? parseTRDate(data.advancePaidAt) : new Date();
  } catch { return Response.json({ message: "Sipariş tarihlerini kontrol edin." }, { status: 400 }); }
  const items = data.items
    ? data.items.map((item) => ({ ...item, description: item.description || null, productType: item.productType || null, productSubtype: item.productSubtype || null, dimensions: item.dimensions || null, total: Math.round(item.quantity * item.unitPrice * 100) / 100 }))
    : offer
      ? (offer.items.length ? offer.items.map(({ name, description, quantity, unit, unitPrice, total }) => ({ name, description, quantity, unit, unitPrice, total })) : [{ name: offer.subject, description: offer.details, quantity: 1, unit: "Adet", unitPrice: offer.amount, total: offer.amount }])
      : [];
  const amount = Math.round(items.reduce((sum, item) => sum + item.total, 0) * 100) / 100;
  if (amount <= 0) return Response.json({ message: "Sipariş toplamı sıfırdan büyük olmalıdır." }, { status: 400 });
  if (data.customerAdvanceAmount > amount || data.requiredAdvanceAmount > amount) return Response.json({ message: "Avans tutarları sipariş toplamını aşamaz." }, { status: 400 });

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
          status: "ONAYLANDI", workflowStage: "TEKNIK_OFIS", customerAdvanceAmount: data.customerAdvanceAmount, requiredAdvanceAmount: data.requiredAdvanceAmount, freightResponsibility: data.freightResponsibility, orderType: data.orderType, notes: data.notes?.trim() || null, amount, currency: offer?.currency || "TRY",
          items: { create: items },
          documents: { create: stored.map(({ fullPath: _fullPath, ...document }) => ({ ...document, tenantId: user.tenantId, customerId: customer.id, userId: user.id })) },
          production: { create: { tenantId: user.tenantId, number: `URT-${year}-${String(jobCount + 1).padStart(4, "0")}`, status: "PLANLANDI", tasks: { create: buildTaskList(items, data.orderType, user.tenantId) } } },
          workflowEvents: { create: { tenantId: user.tenantId, actorId: user.id, toStage: "TEKNIK_OFIS", note: "Sipariş teknik ofis onayına gönderildi." } },
          ...(data.customerAdvanceAmount > 0 && advancePaidAt ? { payments: { create: { tenantId: user.tenantId, userId: user.id, kind: "ADVANCE", amount: data.customerAdvanceAmount, method: data.advanceMethod, paidAt: advancePaidAt } } } : {}),
        },
        include: { customer: { select: { id: true, name: true, code: true } }, items: true, documents: documentSummary, production: true, offer: { select: { id: true, number: true } } },
      });
      await tx.customer.update({ where: { id: customer.id }, data: { status: "SIPARIS_VERILDI" } });
      if (offer) await tx.offer.update({ where: { id: offer.id }, data: { status: "SIPARISE_DONDU", linkedOrderId: created.id } });
      await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "order", entityId: created.id, action: "CREATED", changes: JSON.stringify({ number: created.number, amount, orderType: data.orderType, documentCount: stored.length, sourceOfferId: offer?.id || null }) } });
      await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "customer", entityId: customer.id, action: "ORDER_CREATED", changes: JSON.stringify({ orderId: created.id, number: created.number, amount }) } });
      const technicalUsers = await tx.user.findMany({ where: { tenantId: user.tenantId, active: true, role: { in: ["TECHNICAL_OFFICE", "ADMIN"] } }, select: { id: true } });
      for (const recipient of technicalUsers) if (recipient.id !== user.id) await tx.notification.create({ data: { tenantId: user.tenantId, userId: recipient.id, title: "Teknik ofis onayı bekliyor", message: `${created.number} siparişi teknik inceleme için gönderildi.`, kind: "ORDER_WORKFLOW", dedupeKey: `order-created:${created.id}:${recipient.id}` } });
      return created;
    });
    await notifyWorkflowByEmail(user.tenantId, order.number, "Teknik Ofis Onayı", ["TECHNICAL_OFFICE"]);
    return Response.json({ order }, { status: 201 });
  } catch (error) {
    await removeSalesDocuments(stored);
    console.error("Order creation failed", error);
    return Response.json({ message: "Sipariş kaydedilemedi. Aynı müşteri veya teklif için tekrar deneyin." }, { status: 409 });
  }
}

function buildTaskList(items: Array<{ name: string; productType?: string | null; productSubtype?: string | null }>, orderType: string, tenantId: string) {
  const types = new Set(items.map((item) => item.productType).filter((type): type is string => Boolean(type)));
  const rows: Array<{ tenantId: string; name: string; department: string; sortOrder: number; optional: boolean }> = [];
  let sortOrder = 0;
  for (const type of types) {
    const template = productionTaskTemplates[type];
    if (template) for (const name of template.tasks) rows.push({ tenantId, name, department: "PRODUCTION", sortOrder: sortOrder++, optional: false });
    const features = items.filter((item) => item.productType === type).map((item) => `${item.name} ${item.productSubtype || ""}`).join(" ").toLocaleLowerCase("tr-TR");
    if (type === "CONTAINER" && features.includes("yükseltilmiş çatı")) rows.push({ tenantId, name: "Yükseltilmiş çatı imalatı", department: "PRODUCTION", sortOrder: sortOrder++, optional: false });
    if (type === "CONTAINER" && features.includes("ek çatı")) for (const name of ["Ek çatı makas imalatı", "Ek çatı mapa montajı", "Ek çatı sac montajı", "Ek çatı saçak ve mahya montajı"]) rows.push({ tenantId, name, department: "PRODUCTION", sortOrder: sortOrder++, optional: false });
  }
  if (orderType === "M" || orderType === "MA") {
    for (const type of types) for (const name of fieldTaskTemplates[type] || []) {
      const optional = type === "PREFABRIC"
        ? ["Arakat montajı", "Merdiven montajı", "Asma tavan montajı", "Vitrifiye montajı", "Zemin kaplaması", "Şap işi", "Mobilya işi"].includes(name)
        : !["Konteynerlerin birleştirilmesi", "İç birleşim elemanlarının montajı"].includes(name);
      rows.push({ tenantId, name, department: "ASSEMBLY", sortOrder: sortOrder++, optional });
    }
  }
  return rows;
}
