import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession } from "@/lib/auth";

const schema = z.object({
  customerId: z.string().min(1), phone: z.string().trim().min(5).max(40),
  happenedAt: z.iso.datetime(), direction: z.enum(["GELEN", "GIDEN"]),
  answered: z.boolean(), durationSeconds: z.number().int().min(0).max(24 * 60 * 60),
  notes: z.string().max(2000).optional(), createFollowUp: z.boolean().default(false),
});

export async function POST(request: Request) {
  const user = await getModuleSession("calls");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "Arama bilgilerini kontrol edin." }, { status: 400 });
  const data = parsed.data;
  const customer = await db.customer.findFirst({ where: { id: data.customerId, tenantId: user.tenantId, archivedAt: null }, select: { id: true, name: true, ownerId: true } });
  if (!customer) return Response.json({ message: "Müşteri bulunamadı." }, { status: 404 });

  const happenedAt = new Date(data.happenedAt);
  const saved = await db.$transaction(async (tx) => {
    let meeting = null;
    let task = null;
    if (data.answered && data.notes?.trim()) {
      meeting = await tx.meeting.create({ data: {
        tenantId: user.tenantId, customerId: customer.id, userId: user.id,
        type: data.direction === "GELEN" ? "GELEN_TELEFON" : "GIDEN_TELEFON", happenedAt,
        subject: data.direction === "GELEN" ? "Gelen telefon görüşmesi" : "Giden telefon görüşmesi",
        notes: data.notes.trim(), result: "BILGI_VERILDI",
      }, select: { id: true } });
      await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "meeting", entityId: meeting.id, action: "MOBILE_CALL_NOTE" } });
      if (customer.ownerId && customer.ownerId !== user.id) await tx.notification.create({ data: {
        tenantId: user.tenantId, userId: customer.ownerId, title: "Telefon görüşmesi müşterinize yönlendirildi",
        message: `${customer.name} için yeni bir görüşme notu var.`, kind: "CUSTOMER_CALL_NOTE", dedupeKey: `mobile-call-note:${meeting.id}`,
      } });
    }
    if (!data.answered && data.createFollowUp) {
      const assigneeId = customer.ownerId || user.id;
      task = await tx.task.create({ data: {
        tenantId: user.tenantId, customerId: customer.id, assigneeId, creatorId: user.id,
        title: `Müşteriye geri dönüş: ${customer.name}`, description: "Mobil uygulamada cevapsız arama olarak işaretlendi.",
        dueAt: new Date(), priority: "YUKSEK",
      }, select: { id: true } });
      if (assigneeId !== user.id) await tx.notification.create({ data: {
        tenantId: user.tenantId, userId: assigneeId, title: "Müşteriden cevapsız arama",
        message: `${customer.name} için geri dönüş görevi oluşturuldu.`, kind: "MISSED_CUSTOMER_CALL", dedupeKey: `mobile-missed:${task.id}`,
      } });
    }
    return { meeting, task };
  });
  return Response.json({ ok: true, ...saved }, { status: 201 });
}
