import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";
import { istanbulMonthStart, istanbulStartOfDay } from "@/lib/dates";

export async function GET() {
  const user = await getModuleSession("dashboard");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  const scope = isManager(user.role) ? {} : { ownerId: user.id };
  const now = new Date(); const startMonth = istanbulMonthStart(now); const today = istanbulStartOfDay(now); const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
  const customers = { tenantId: user.tenantId, archivedAt: null, ...scope };
  const meetingScope = { tenantId: user.tenantId, ...(isManager(user.role) ? {} : { customer: { ownerId: user.id } }) };
  const taskScope = { tenantId: user.tenantId, ...(isManager(user.role) ? {} : user.role === "SALES" ? { customer: { ownerId: user.id } } : { assigneeId: user.id }) };
  const offerScope = { tenantId: user.tenantId, ...(isManager(user.role) ? {} : { customer: { ownerId: user.id } }) };
  const [totalCustomers, activeCustomers, newThisMonth, monthMeetings, todayMeetings, todayTasks, overdueTasks, pendingOffers, wonOffers, lostOffers, orderedOffers, recentCustomers, upcomingTasks, recentMeetings, upcomingMeetings, trend, offerTotal, converted, concludedOffers] = await Promise.all([
    db.customer.count({ where: customers }), db.customer.count({ where: { ...customers, status: { not: "PASIF" } } }), db.customer.count({ where: { ...customers, createdAt: { gte: startMonth } } }), db.meeting.count({ where: { ...meetingScope, happenedAt: { gte: startMonth } } }), db.meeting.count({ where: { ...meetingScope, happenedAt: { gte: today, lt: tomorrow } } }),
    db.task.count({ where: { ...taskScope, dueAt: { gte: today, lt: tomorrow }, status: { notIn: ["TAMAMLANDI", "IPTAL"] } } }), db.task.count({ where: { ...taskScope, dueAt: { lt: today }, status: { notIn: ["TAMAMLANDI", "IPTAL"] } } }),
    db.offer.count({ where: { ...offerScope, status: { in: ["HAZIRLANIYOR", "SUNULDU", "DEGERLENDIRILIYOR", "REVIZYON"] } } }), db.offer.count({ where: { ...offerScope, status: "OLUMLU" } }), db.offer.count({ where: { ...offerScope, status: "OLUMSUZ" } }), db.offer.count({ where: { ...offerScope, status: "SIPARISE_DONDU" } }),
    db.customer.findMany({ where: customers, select: { id: true, code: true, name: true, city: true, status: true, createdAt: true, owner: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 5 }),
    db.task.findMany({ where: { ...taskScope, status: { notIn: ["TAMAMLANDI", "IPTAL"] }, dueAt: { gte: today } }, select: { id: true, title: true, dueAt: true, priority: true, status: true, customer: { select: { name: true } } }, orderBy: { dueAt: "asc" }, take: 5 }),
    db.meeting.findMany({ where: meetingScope, select: { id: true, type: true, happenedAt: true, subject: true, result: true, customer: { select: { name: true } }, user: { select: { name: true } } }, orderBy: { happenedAt: "desc" }, take: 5 }),
    db.meeting.findMany({ where: { ...meetingScope, happenedAt: { gte: today } }, select: { id: true, type: true, happenedAt: true, subject: true, customer: { select: { name: true } } }, orderBy: { happenedAt: "asc" }, take: 5 }),
    Promise.all(Array.from({ length: 6 }, (_, index) => { const currentMonth = istanbulMonthStart(now); const month = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 5 + index, 1); const isoMonth = new Date(`${month.getFullYear()}-${String(month.getMonth()+1).padStart(2,"0")}-01T00:00:00+03:00`); const next = new Date(isoMonth.getFullYear(), isoMonth.getMonth() + 1, 1); return Promise.all([db.customer.count({ where: { ...customers, createdAt: { gte: isoMonth, lt: next } } }), db.meeting.count({ where: { ...meetingScope, happenedAt: { gte: isoMonth, lt: next } } })]).then(([newCustomers, meetings]) => ({ month: isoMonth.toLocaleDateString("tr-TR", { month: "short", timeZone: "Europe/Istanbul" }), customers: newCustomers, meetings })); })),
    db.offer.count({ where: offerScope }), db.offer.count({ where: { ...offerScope, status: "SIPARISE_DONDU" } }), db.offer.count({ where: { ...offerScope, status: { in: ["OLUMLU", "OLUMSUZ", "SIPARISE_DONDU"] } } }),
  ]);
  return Response.json({ metrics: { totalCustomers, activeCustomers, newThisMonth, monthMeetings, todayMeetings, todayTasks, overdueTasks, pendingOffers, wonOffers, lostOffers, orderedOffers, offerTotal, converted, conversionRate: concludedOffers ? Math.round(converted / concludedOffers * 100) : 0 }, recentCustomers, upcomingTasks, recentMeetings, upcomingMeetings, trend });
}
