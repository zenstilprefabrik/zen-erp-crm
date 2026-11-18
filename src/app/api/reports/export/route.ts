import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";
import { parseTRDate } from "@/lib/dates";

const cell = (value: unknown) => { const raw = String(value ?? ""); const safe = /^[\s]*[=+\-@]/.test(raw) ? `'${raw}` : raw; return `"${safe.replaceAll('"', '""')}"`; };

export async function GET(request: Request) {
  const user = await getModuleSession("reports");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  if (!isManager(user.role)) return Response.json({ message: "Rapor dışa aktarma yetkiniz bulunmuyor." }, { status: 403 });
  const type = new URL(request.url).searchParams.get("type") || "customers";
  const params = new URL(request.url).searchParams;
  let from: Date | undefined; let until: Date | undefined;
  try { if (params.get("from")) from = parseTRDate(`${params.get("from")}T00:00`); if (params.get("to")) until = new Date(parseTRDate(`${params.get("to")}T00:00`).getTime() + 86400000); }
  catch { return Response.json({ message: "Dışa aktarma tarih aralığını kontrol edin." }, { status: 400 }); }
  const dateFilter = (field: "createdAt" | "date" | "happenedAt") => (from || until ? { [field]: { ...(from ? { gte: from } : {}), ...(until ? { lt: until } : {}) } } : {});
  let header: string[];
  let rows: Array<Array<string | number>>;
  if (type === "customers") {
    header = ["Müşteri kodu", "Firma / müşteri adı", "Yetkili kişi", "Telefon", "E-posta", "İl", "İlçe", "Sorumlu", "Durum", "Kategori", "Kayıt tarihi"];
    const data = await db.customer.findMany({ where: { tenantId: user.tenantId, archivedAt: null, ...dateFilter("createdAt") }, select: { code: true, name: true, contactName: true, phone: true, email: true, city: true, district: true, status: true, category: true, createdAt: true, owner: { select: { name: true } } }, orderBy: { createdAt: "desc" } });
    rows = data.map((x) => [x.code, x.name, x.contactName || "", x.phone || "", x.email || "", x.city || "", x.district || "", x.owner?.name || "", x.status, x.category, x.createdAt.toLocaleDateString("tr-TR")]);
  } else if (type === "offers") {
    header = ["Teklif numarası", "Müşteri", "Konu", "Tutar (TRY)", "Durum", "Teklif tarihi", "Sorumlu"];
    const data = await db.offer.findMany({ where: { tenantId: user.tenantId, ...dateFilter("date") }, include: { customer: { select: { name: true } }, user: { select: { name: true } } }, orderBy: { date: "desc" } });
    rows = data.map((x) => [x.number, x.customer.name, x.subject, x.amount, x.status, x.date.toLocaleDateString("tr-TR"), x.user.name]);
  } else if (type === "meetings") {
    header = ["Tarih", "Müşteri", "Personel", "Görüşme türü", "Konu", "Sonuç"];
    const data = await db.meeting.findMany({ where: { tenantId: user.tenantId, ...dateFilter("happenedAt") }, include: { customer: { select: { name: true } }, user: { select: { name: true } } }, orderBy: { happenedAt: "desc" } });
    rows = data.map((x) => [x.happenedAt.toLocaleString("tr-TR"), x.customer.name, x.user.name, x.type, x.subject || "", x.result]);
  } else return Response.json({ message: "Rapor türü bulunamadı." }, { status: 400 });
  const csv = "\uFEFF" + [header, ...rows].map((row) => row.map(cell).join(";")).join("\r\n");
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="zen-crm-${type}.csv"`, "Cache-Control": "private, no-store" } });
}
