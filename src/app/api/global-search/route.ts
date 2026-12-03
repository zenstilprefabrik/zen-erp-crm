import { db } from "@/lib/db";
import { getSession, isManager } from "@/lib/auth";

export async function GET(request: Request) {
  const user = await getSession();
  if (!user) return Response.json({ results: [] }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const query = new URL(request.url).searchParams.get("q")?.trim().slice(0, 80) || "";
  if (query.length < 2) return Response.json({ results: [] }, { headers: { "Cache-Control": "private, no-store" } });
  const canManage = isManager(user.role);
  const results: Array<{ title: string; subtitle: string; href: string; kind: string }> = [];
  const requestQuery = query.replace(/^MTA-/i, "");
  const [customers, offers, orders, jobs, requests, materials] = await Promise.all([
    user.modules?.includes("customers") ? db.customer.findMany({ where: { tenantId: user.tenantId, archivedAt: null, ...(canManage ? {} : { ownerId: user.id }), OR: [{ code: { contains: query } }, { name: { contains: query } }] }, select: { id: true, code: true, name: true }, take: 5 }) : [],
    user.modules?.includes("offers") ? db.offer.findMany({ where: { tenantId: user.tenantId, ...(canManage ? {} : { userId: user.id }), number: { contains: query } }, select: { id: true, number: true, subject: true, customer: { select: { name: true } } }, take: 5 }) : [],
    user.modules?.includes("orders") ? db.salesOrder.findMany({ where: { tenantId: user.tenantId, ...(canManage || user.role === "PRODUCTION" ? {} : { userId: user.id }), number: { contains: query } }, select: { id: true, number: true, customer: { select: { name: true } } }, take: 5 }) : [],
    user.modules?.includes("production") ? db.productionJob.findMany({ where: { tenantId: user.tenantId, ...(canManage || user.role === "PRODUCTION" ? {} : { order: { userId: user.id } }), OR: [{ number: { contains: query } }, { order: { number: { contains: query } } }] }, select: { id: true, number: true, order: { select: { number: true, customer: { select: { name: true } } } } }, take: 5 }) : [],
    user.modules?.includes("purchase-requests") ? db.purchaseRequest.findMany({ where: { tenantId: user.tenantId, OR: [{ id: { contains: requestQuery } }, { materialName: { contains: query } }] }, select: { id: true, materialName: true, status: true }, take: 5 }) : [],
    user.modules?.includes("purchasing") ? db.purchaseMaterial.findMany({ where: { tenantId: user.tenantId, OR: [{ code: { contains: query } }, { description: { contains: query } }] }, select: { id: true, code: true, description: true }, take: 5 }) : [],
  ]);
  results.push(...customers.map((item) => ({ title: item.name, subtitle: item.code, href: `/customers/${item.id}`, kind: "Müşteri" })));
  results.push(...offers.map((item) => ({ title: item.number, subtitle: `${item.subject} · ${item.customer.name}`, href: `/offers?search=${encodeURIComponent(item.number)}`, kind: "Teklif" })));
  results.push(...orders.map((item) => ({ title: item.number, subtitle: `Sipariş · ${item.customer.name}`, href: `/orders?search=${encodeURIComponent(item.number)}`, kind: "Sipariş" })));
  results.push(...jobs.map((item) => ({ title: item.number, subtitle: user.role === "PRODUCTION" ? `Üretim · ${item.order.number}` : `Üretim · ${item.order.number} · ${item.order.customer.name}`, href: `/production?search=${encodeURIComponent(item.number)}`, kind: "Üretim" })));
  results.push(...requests.map((item) => ({ title: `MTA-${item.id.slice(-8).toUpperCase()}`, subtitle: `${item.materialName} · ${item.status}`, href: `/purchase-requests?search=${encodeURIComponent(`MTA-${item.id.slice(-8).toUpperCase()}`)}`, kind: "Malzeme talebi" })));
  results.push(...materials.map((item) => ({ title: item.code, subtitle: item.description, href: `/purchasing?search=${encodeURIComponent(item.code)}`, kind: "Malzeme fiyatı" })));
  return Response.json({ results: results.slice(0, 12) }, { headers: { "Cache-Control": "private, no-store" } });
}
