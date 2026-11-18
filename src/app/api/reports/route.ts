import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";
import { parseTRDate } from "@/lib/dates";

export async function GET(request: Request) {
  const user = await getModuleSession("reports");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  if (!isManager(user.role)) return Response.json({ message: "Raporları görüntüleme yetkiniz bulunmuyor." }, { status: 403 });
  const params = new URL(request.url).searchParams;
  let from: Date | undefined; let until: Date | undefined;
  try {
    if (params.get("from")) from = parseTRDate(`${params.get("from")}T00:00`);
    if (params.get("to")) until = new Date(parseTRDate(`${params.get("to")}T00:00`).getTime() + 86400000);
  } catch { return Response.json({ message: "Rapor tarih aralığını kontrol edin." }, { status: 400 }); }
  if (from && until && from >= until) return Response.json({ message: "Başlangıç tarihi bitiş tarihinden önce olmalı." }, { status: 400 });
  const customerBase = { tenantId: user.tenantId, archivedAt: null };
  const customerPeriod = { ...customerBase, ...(from || until ? { createdAt: { ...(from ? { gte: from } : {}), ...(until ? { lt: until } : {}) } } : {}) };
  const meetingWhere = { tenantId: user.tenantId, ...(from || until ? { happenedAt: { ...(from ? { gte: from } : {}), ...(until ? { lt: until } : {}) } } : {}) };
  const offerWhere = { tenantId: user.tenantId, ...(from || until ? { date: { ...(from ? { gte: from } : {}), ...(until ? { lt: until } : {}) } } : {}) };
  const [customers, meetings, offers, byCity, bySource, byOwner, meetingTypes, offerStates, meetingResults, people] = await Promise.all([
    db.customer.count({ where: customerBase }), db.meeting.count({ where: meetingWhere }),
    db.offer.findMany({ where: offerWhere, select: { amount: true, status: true } }),
    db.customer.groupBy({ by: ["city"], where: customerPeriod, _count: { _all: true }, orderBy: { _count: { city: "desc" } }, take: 8 }),
    db.customer.groupBy({ by: ["source"], where: customerPeriod, _count: { _all: true }, orderBy: { _count: { source: "desc" } }, take: 8 }),
    db.customer.groupBy({ by: ["ownerId"], where: customerPeriod, _count: { _all: true } }),
    db.meeting.groupBy({ by: ["type"], where: meetingWhere, _count: { _all: true } }),
    db.offer.groupBy({ by: ["status"], where: offerWhere, _count: { _all: true } }),
    db.meeting.groupBy({ by: ["result"], where: meetingWhere, _count: { _all: true } }),
    db.user.findMany({ where: { tenantId: user.tenantId, active: true }, select: { id: true, name: true } }),
  ]);
  const outcomes = offers.filter((offer) => ["OLUMLU", "OLUMSUZ", "SIPARISE_DONDU"].includes(offer.status)).length;
  const converted = offers.filter((offer) => offer.status === "SIPARISE_DONDU").length;
  return Response.json({ summary: { customers, meetings, offers: offers.length, pending: offers.filter((offer) => ["HAZIRLANIYOR", "SUNULDU", "DEGERLENDIRILIYOR", "REVIZYON"].includes(offer.status)).length, won: offers.filter((offer) => offer.status === "OLUMLU").length, lost: offers.filter((offer) => offer.status === "OLUMSUZ").length, ordered: converted, totalAmount: offers.reduce((sum, offer) => sum + offer.amount, 0), conversionRate: outcomes ? Math.round(converted / outcomes * 100) : 0 }, byCity: byCity.map((entry) => ({ name: entry.city || "Belirtilmemiş", count: entry._count._all })), bySource: bySource.map((entry) => ({ name: entry.source || "Belirtilmemiş", count: entry._count._all })), byOwner: byOwner.map((entry) => ({ name: people.find((person) => person.id === entry.ownerId)?.name || "Atanmamış", count: entry._count._all })).sort((a,b) => b.count-a.count), meetingTypes: meetingTypes.map((entry) => ({ name: entry.type, count: entry._count._all })), meetingResults: meetingResults.map((entry) => ({ name: entry.result, count: entry._count._all })), offerStates: offerStates.map((entry) => ({ name: entry.status, count: entry._count._all })) });
}
