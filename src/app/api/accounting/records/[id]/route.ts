import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";
import { accountingRecordToDto } from "@/lib/accounting-records";

const schema = z.object({ status: z.enum(["SETTLED", "RECONCILED"]) });

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getModuleSession("accounting");
  if (!user) return Response.json({ message: "Muhasebe modülüne erişiminiz yok." }, { status: 403 });
  if (user.role !== "ACCOUNTING" && !isManager(user.role)) return Response.json({ message: "Muhasebe kaydı güncelleme yetkiniz yok." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "Kayıt durumunu kontrol edin." }, { status: 400 });
  const { id } = await context.params;
  const record = await db.accountingRecord.findFirst({ where: { id, tenantId: user.tenantId } });
  if (!record) return Response.json({ message: "Muhasebe kaydı bulunamadı." }, { status: 404 });
  if (parsed.data.status === "RECONCILED" && record.recordType !== "CURRENT_ACCOUNT") return Response.json({ message: "Mutabakat yalnızca cari hesap kayıtlarında yapılabilir." }, { status: 409 });
  if (parsed.data.status === "SETTLED" && !["CURRENT_ACCOUNT", "INSTRUMENT", "PAYROLL_EXPENSE"].includes(record.recordType)) return Response.json({ message: "Bu kayıt kapatılamaz." }, { status: 409 });
  const updated = await db.accountingRecord.update({ where: { id }, data: parsed.data.status === "RECONCILED" ? { reconciledAt: new Date() } : { status: "SETTLED" } });
  await db.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "accounting-record", entityId: id, action: parsed.data.status, changes: JSON.stringify({ previousStatus: record.status, status: updated.status }) } });
  return Response.json({ record: accountingRecordToDto(updated) });
}
