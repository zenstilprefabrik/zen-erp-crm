import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";
import { parseTRDate } from "@/lib/dates";
import { accountingRecordToDto } from "@/lib/accounting-records";
import { parseMoneyToCents } from "@/lib/money";

const types = ["CURRENT_ACCOUNT", "CASH_BANK", "INSTRUMENT", "PAYROLL_EXPENSE"] as const;
const schema = z.object({
  recordType: z.enum(types),
  title: z.string().trim().min(2).max(180),
  counterpartyType: z.enum(["CUSTOMER", "SUPPLIER", "EMPLOYEE"]).optional(),
  counterpartyName: z.string().trim().max(180).optional(),
  direction: z.enum(["RECEIVABLE", "PAYABLE", "IN", "OUT"]),
  category: z.string().trim().max(100).optional(),
  amount: z.preprocess((value) => parseMoneyToCents(value) ?? Number.NaN, z.number().int().positive().max(100_000_000_000)),
  recordDate: z.string().min(1),
  dueDate: z.string().optional(),
  method: z.string().trim().max(80).optional(),
  reference: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(2000).optional(),
});

export async function GET(request: Request) {
  const user = await getModuleSession("accounting");
  if (!user) return Response.json({ message: "Muhasebe modülüne erişiminiz yok." }, { status: 403 });
  const searchParams = new URL(request.url).searchParams;
  const type = searchParams.get("type");
  const parsedSkip = Number(searchParams.get("skip") || 0);
  const parsedTake = Number(searchParams.get("take") || 200);
  const skip = Number.isSafeInteger(parsedSkip) && parsedSkip >= 0 ? parsedSkip : 0;
  const take = Number.isSafeInteger(parsedTake) ? Math.min(200, Math.max(1, parsedTake)) : 200;
  const where = { tenantId: user.tenantId, ...(type && types.includes(type as typeof types[number]) ? { recordType: type } : {}) };
  const [records, total, openReceivable, openPayable, dueInstruments] = await Promise.all([
    db.accountingRecord.findMany({ where, orderBy: [{ dueDate: "asc" }, { recordDate: "desc" }, { id: "asc" }], skip, take }),
    db.accountingRecord.count({ where }),
    db.accountingRecord.aggregate({ where: { tenantId: user.tenantId, recordType: "CURRENT_ACCOUNT", direction: "RECEIVABLE", status: { not: "SETTLED" } }, _sum: { amountCents: true } }),
    db.accountingRecord.aggregate({ where: { tenantId: user.tenantId, recordType: "CURRENT_ACCOUNT", direction: "PAYABLE", status: { not: "SETTLED" } }, _sum: { amountCents: true } }),
    db.accountingRecord.aggregate({ where: { tenantId: user.tenantId, recordType: "INSTRUMENT", status: "OPEN" }, _sum: { amountCents: true } }),
  ]);
  return Response.json({ records: records.map(accountingRecordToDto), total, summary: { openReceivableCents: openReceivable._sum.amountCents || 0, openPayableCents: openPayable._sum.amountCents || 0, dueInstrumentsCents: dueInstruments._sum.amountCents || 0 } }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getModuleSession("accounting");
  if (!user) return Response.json({ message: "Muhasebe modülüne erişiminiz yok." }, { status: 403 });
  if (user.role !== "ACCOUNTING" && !isManager(user.role)) return Response.json({ message: "Muhasebe kaydı oluşturma yetkiniz yok." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "Muhasebe kayıt alanlarını kontrol edin." }, { status: 400 });
  const data = parsed.data;
  if (["CURRENT_ACCOUNT", "INSTRUMENT"].includes(data.recordType) && (!data.counterpartyType || !data.counterpartyName || !["RECEIVABLE", "PAYABLE"].includes(data.direction))) return Response.json({ message: "Cari/tedarikçi, işlem yönü ve karşı taraf bilgilerini girin." }, { status: 400 });
  if (data.recordType === "INSTRUMENT" && !data.dueDate) return Response.json({ message: "Çek veya senet için vade tarihi zorunludur." }, { status: 400 });
  if (data.recordType === "CASH_BANK" && !["IN", "OUT"].includes(data.direction)) return Response.json({ message: "Nakit veya banka hareketi giriş/çıkış olarak seçilmelidir." }, { status: 400 });
  if (data.recordType === "PAYROLL_EXPENSE" && (!data.category || data.direction !== "OUT")) return Response.json({ message: "Personel/gider türünü seçin." }, { status: 400 });
  let recordDate: Date; let dueDate: Date | null = null;
  try { recordDate = parseTRDate(data.recordDate); if (data.dueDate) dueDate = parseTRDate(data.dueDate); }
  catch { return Response.json({ message: "Kayıt ve vade tarihlerini kontrol edin." }, { status: 400 }); }
  const counterpartyType = data.recordType === "PAYROLL_EXPENSE" ? "EMPLOYEE" : data.counterpartyType;
  const amount = data.amount / 100;
  const record = await db.accountingRecord.create({ data: { tenantId: user.tenantId, createdById: user.id, recordType: data.recordType, title: data.title, counterpartyType, counterpartyName: data.counterpartyName?.trim() || null, direction: data.direction, category: data.category?.trim() || null, amount, amountCents: data.amount, recordDate, dueDate, method: data.method?.trim() || null, reference: data.reference?.trim() || null, notes: data.notes?.trim() || null }, });
  await db.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "accounting-record", entityId: record.id, action: "CREATED", changes: JSON.stringify({ recordType: record.recordType, direction: record.direction, amount: record.amountCents / 100 }) } });
  return Response.json({ record: accountingRecordToDto(record) }, { status: 201 });
}
