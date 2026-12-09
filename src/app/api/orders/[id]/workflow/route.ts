import { z } from "zod";
import { db } from "@/lib/db";
import { getSession, isManager } from "@/lib/auth";
import { canActOnWorkflow, nextWorkflowStage, orderWorkflowStages, productionUnitForTypes, workflowDepartmentForStage, workflowLabels, type OrderWorkflowStage } from "@/lib/order-workflow";
import { originAllowed } from "@/lib/http-security";
import { notifyWorkflowByEmail } from "@/lib/tenant-mail";

const bodySchema = z.object({ toStage: z.enum(orderWorkflowStages), note: z.string().trim().max(2000).optional(), freightResponsibility: z.enum(["COMPANY", "CUSTOMER"]).optional() });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getSession();
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "İş akışı bilgilerini kontrol edin." }, { status: 400 });
  const { id } = await context.params;
  const order = await db.salesOrder.findFirst({ where: { id, tenantId: user.tenantId }, select: { id: true, number: true, userId: true, orderType: true, workflowStage: true, workflowReturnStage: true, freightResponsibility: true, customerId: true, amount: true, requiredAdvanceAmount: true, items: { select: { productType: true } } } });
  if (!order) return Response.json({ message: "Sipariş bulunamadı veya erişim yetkiniz yok." }, { status: 404 });
  const current = order.workflowStage as OrderWorkflowStage;
  const productTypes = order.items.map((item) => item.productType);
  if (!canActOnWorkflow(user.role, current, productTypes) || (user.role === "SALES" && order.userId !== user.id && !isManager(user.role))) return Response.json({ message: "Bu aşamada işlem yapma yetkiniz bulunmuyor." }, { status: 403 });
  const isPrefab = order.items.some((item) => item.productType === "PREFABRIC");
  if (!nextWorkflowStage(current, parsed.data.toStage, order.orderType, parsed.data.freightResponsibility || order.freightResponsibility, order.workflowReturnStage as OrderWorkflowStage | null, isPrefab)) return Response.json({ message: "Bu aşamadan seçilen adıma geçiş yapılamaz." }, { status: 409 });
  if (current === "BETON_FOTO" && parsed.data.toStage === "URETIM_SIRASI") return Response.json({ message: "Beton fotoğrafını yükleyin; sipariş fotoğraf yüklendiğinde otomatik olarak üretim sırasına alınır." }, { status: 409 });
  if (current === "URETIM" && parsed.data.toStage === "KALITE_KONTROL") {
    const openTasks = await db.productionTask.count({ where: { tenantId: user.tenantId, job: { orderId: order.id }, status: { not: "TAMAMLANDI" } } });
    if (openTasks > 0) return Response.json({ message: "Kalite kontrolüne göndermeden önce tüm üretim iş kalemlerini tamamlayın." }, { status: 409 });
  }
  if (["IADE_DUZELTME", "URETIM"].includes(parsed.data.toStage) && !parsed.data.note?.trim()) return Response.json({ message: "Geri gönderme veya düzeltme için açıklama yazın." }, { status: 400 });
  const payments = await db.orderPayment.aggregate({ where: { tenantId: user.tenantId, orderId: order.id }, _sum: { amount: true } });
  const paid = payments._sum.amount || 0;
  if (current === "MALIYET" && parsed.data.toStage === "MUHASEBE_AVANS") {
    const costItems = await db.salesOrderItem.findMany({ where: { orderId: order.id }, select: { quantity: true, costPrice: true } });
    if (costItems.some((item) => item.costPrice == null)) return Response.json({ message: "Muhasebeye göndermeden önce tüm ürün kalemlerinin maliyetini girin." }, { status: 409 });
    const costTotal = costItems.reduce((sum, item) => sum + item.quantity * (item.costPrice || 0), 0);
    if (costTotal > order.amount) return Response.json({ message: "Maliyet satış tutarını aşıyor. Siparişi satış düzeltmesine geri gönderin." }, { status: 409 });
  }
  if (current === "MUHASEBE_AVANS" && parsed.data.toStage === "SATINALMA" && paid < order.requiredAdvanceAmount && (parsed.data.note?.trim().length || 0) < 5) return Response.json({ message: `Alınan avans ${order.requiredAdvanceAmount - paid} eksik. Eksik avansla satın almaya gönderme kararını açıklamaya yazın.` }, { status: 409 });
  if (current === "MUHASEBE_KALAN" && parsed.data.toStage === "SATIS_SEVK" && paid < order.amount) return Response.json({ message: `Siparişin kalan ödemesi tamamlanmamış. Kalan tutar: ${order.amount - paid}.` }, { status: 409 });
  const stage = parsed.data.toStage;
  const result = await db.$transaction(async (tx) => {
    const returnStage = stage === "SATIS_DUZELTME" ? current : ["TEKNIK_OFIS", "MALIYET", "MUHASEBE_AVANS", "SATINALMA"].includes(current) && current === order.workflowReturnStage ? null : (current === "SATIS_DUZELTME" ? null : order.workflowReturnStage);
    const updated = await tx.salesOrder.update({ where: { id: order.id }, data: { workflowStage: stage, workflowReturnStage: returnStage, ...(parsed.data.freightResponsibility ? { freightResponsibility: parsed.data.freightResponsibility } : {}) } });
    await tx.orderWorkflowEvent.create({ data: { tenantId: user.tenantId, orderId: order.id, actorId: user.id, fromStage: current, toStage: stage, note: parsed.data.note?.trim() || null } });
    await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "order", entityId: order.id, action: "WORKFLOW_STAGE_CHANGED", changes: JSON.stringify({ from: current, to: stage, note: parsed.data.note?.trim() || null }) } });
    const stageRole: Record<string, string[]> = { TEKNIK_OFIS: ["TECHNICAL_OFFICE"], MALIYET: ["COSTING"], MUHASEBE_AVANS: ["ACCOUNTING"], MUHASEBE_KALAN: ["ACCOUNTING"], SATINALMA: ["PURCHASING"], MALZEME_BEKLENIYOR: ["PURCHASING"], MALZEME_TESLIM: ["PURCHASING"], BETON_FOTO: [], URETIM_SIRASI: [], URETIM: ["PRODUCTION_WORKER"], KALITE_KONTROL: ["QUALITY"], SAHA_KALITE_KONTROL: ["QUALITY"], SATIS_SEVK: [], SATIS_DUZELTME: [], MONTAJ_HAZIRLIK: ["ASSEMBLY"], SAHA_MONTAJ: ["ASSEMBLY", "SITE_CHIEF", "PRODUCTION_WORKER"], SEVK: ["SHIPPING"], MUSTERI_ARACI_BEKLENIYOR: [], MUSTERI_ARACI_YUKLENDI: ["SHIPPING"], TAMAMLANDI: ["ADMIN"] };
    const productionRole = productionUnitForTypes(productTypes);
    const roles = ["URETIM_SIRASI", "URETIM"].includes(stage) ? [...(stage === "URETIM" ? [productionRole, "PRODUCTION_WORKER"] : [productionRole])] : stageRole[stage] ?? [];
    const recipients = roles.length
      ? await tx.user.findMany({ where: { tenantId: user.tenantId, active: true, role: { in: roles } }, select: { id: true } })
      : ["BETON_FOTO", "SATIS_SEVK", "SATIS_DUZELTME", "MUSTERI_ARACI_BEKLENIYOR"].includes(stage)
        ? await tx.user.findMany({ where: { tenantId: user.tenantId, active: true, id: order.userId }, select: { id: true } })
        : await tx.user.findMany({ where: { tenantId: user.tenantId, active: true, role: "ADMIN" }, select: { id: true } });
    for (const recipient of recipients) await tx.notification.create({ data: { tenantId: user.tenantId, userId: recipient.id, title: "Sipariş iş akışı güncellendi", message: `${order.number} siparişi yeni aşamaya geçti.`, kind: "ORDER_WORKFLOW", dedupeKey: `workflow:${order.id}:${stage}:${Date.now()}:${recipient.id}` } });
    return updated;
  });
  const productionRole = productionUnitForTypes(productTypes);
  const stageRole: Record<string, string[]> = { TECHNICAL_OFFICE: ["TECHNICAL_OFFICE"], COSTING: ["COSTING"], ACCOUNTING: ["ACCOUNTING"], PURCHASING: ["PURCHASING"], PRODUCTION: [productionRole, ...(stage === "URETIM" ? ["PRODUCTION_WORKER"] : [])], PRODUCTION_PREFABRIC: ["PRODUCTION_PREFABRIC"], PRODUCTION_CONTAINER: ["PRODUCTION_CONTAINER"], QUALITY: ["QUALITY"], ASSEMBLY: ["ASSEMBLY"], SHIPPING: ["SHIPPING"], SALES: [] };
  const emailRoles = stageRole[workflowDepartmentForStage(stage, productionRole)] || [];
  await notifyWorkflowByEmail(user.tenantId, order.number, workflowLabels[stage], emailRoles, emailRoles.length ? undefined : order.userId);
  return Response.json({ order: { id: result.id, workflowStage: result.workflowStage, workflowReturnStage: result.workflowReturnStage } });
}
