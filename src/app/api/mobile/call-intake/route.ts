import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";

const normalize = (value: string) => {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("0090")) digits = digits.slice(4);
  else if (digits.startsWith("90") && digits.length > 10) digits = digits.slice(2);
  else if (digits.startsWith("0") && digits.length > 10) digits = digits.slice(1);
  return digits.slice(-10);
};

const schema = z.object({
  phone: z.string().trim().min(5).max(40), happenedAt: z.iso.datetime(), durationSeconds: z.number().int().min(0).max(86400), answered: z.boolean(),
  notes: z.string().trim().min(2).max(2000), customerId: z.string().min(1).optional(),
  firstName: z.string().trim().max(80).optional(), lastName: z.string().trim().max(80).optional(), companyName: z.string().trim().max(180).optional(),
});

export async function GET(request: Request) {
  const user = await getModuleSession("customers");
  if (!user) return Response.json({ message: "CRM oturumu sona ermiş. Uygulamadan yeniden bağlanın." }, { status: 401 });
  const phone = z.string().trim().min(5).max(40).safeParse(new URL(request.url).searchParams.get("phone"));
  if (!phone.success) return Response.json({ message: "Telefon numarasını kontrol edin." }, { status: 400 });
  const tail = normalize(phone.data);
  if (tail.length < 7) return Response.json({ found: false });
  const customer = await db.customer.findFirst({
    where: { tenantId: user.tenantId, archivedAt: null, ...(isManager(user.role) ? {} : { ownerId: user.id }), OR: [{ phone: { contains: tail } }, { alternatePhone: { contains: tail } }] },
    select: { id: true, code: true, name: true, contactName: true, ownerId: true, owner: { select: { name: true } } },
  });
  return customer
    ? Response.json({ found: true, customer: { id: customer.id, code: customer.code, name: customer.name, contactName: customer.contactName, ownerName: customer.owner?.name || null, assignedToMe: customer.ownerId === user.id } }, { headers: { "Cache-Control": "no-store" } })
    : Response.json({ found: false }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const user = await getModuleSession("customers");
  if (!user) return Response.json({ message: "CRM oturumu sona ermiş. Uygulamadan yeniden bağlanın." }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "Müşteri ve görüşme bilgilerini kontrol edin." }, { status: 400 });
  const data = parsed.data;
  const phoneTail = normalize(data.phone);
  if (phoneTail.length < 7) return Response.json({ message: "Telefon numarasını kontrol edin." }, { status: 400 });
  if (!data.customerId && (!data.firstName?.trim() || !data.lastName?.trim())) return Response.json({ message: "Ad ve soyadı girin." }, { status: 400 });
  const happenedAt = new Date(data.happenedAt);
  const duplicate = await db.customer.findFirst({
    where: { tenantId: user.tenantId, archivedAt: null, OR: [{ phone: { contains: phoneTail } }, { alternatePhone: { contains: phoneTail } }] },
    select: { id: true, code: true, name: true, contactName: true, phone: true, ownerId: true, owner: { select: { name: true } } },
  });
  if (duplicate && !isManager(user.role) && duplicate.ownerId !== user.id) return Response.json({ message: "Bu numara başka bir satış temsilcisinin müşteri kaydıyla eşleşiyor. Firma yöneticinizden destek alın." }, { status: 409 });
  if (data.customerId && (!duplicate || duplicate.id !== data.customerId)) return Response.json({ message: "Seçilen CRM müşterisi bu numarayla eşleşmiyor veya erişim yetkiniz yok." }, { status: 409 });
  if (!data.customerId && duplicate) return Response.json({ message: "Bu numara CRM'de kayıtlı; mevcut müşteri olarak kaydedin.", found: true, customer: { id: duplicate.id, code: duplicate.code, name: duplicate.name, contactName: duplicate.contactName, ownerName: duplicate.owner?.name || null } }, { status: 409 });

  const result = await db.$transaction(async (tx) => {
    let customerId = data.customerId;
    let customerName = duplicate?.name || "";
    let contactName = duplicate?.contactName || "";
    let code = duplicate?.code || "";
    if (!customerId) {
      const firstName = data.firstName!.trim();
      const lastName = data.lastName!.trim();
      const fullName = `${firstName} ${lastName}`.trim();
      const companyName = data.companyName?.trim();
      const year = happenedAt.getFullYear();
      const count = await tx.customer.count({ where: { tenantId: user.tenantId, code: { startsWith: `MUS-${year}-` } } });
      code = `MUS-${year}-${String(count + 1).padStart(4, "0")}`;
      const created = await tx.customer.create({ data: {
        tenantId: user.tenantId, code, name: companyName || fullName, type: companyName ? "FIRMA" : "SAHIS", contactName: companyName ? fullName : null,
        phone: data.phone.trim(), source: "Telefon görüşmesi", category: "POTANSIYEL", status: "YENI", ownerId: user.id,
      }, select: { id: true, name: true, contactName: true } });
      customerId = created.id; customerName = created.name; contactName = created.contactName || "";
    }
    const call = await tx.callLog.create({ data: { tenantId: user.tenantId, userId: user.id, customerId, phone: data.phone.trim(), happenedAt, direction: "GELEN", answered: data.answered, notes: data.notes.trim() }, select: { id: true } });
    let meeting = null;
    if (data.answered) {
      meeting = await tx.meeting.create({ data: { tenantId: user.tenantId, customerId: customerId!, userId: user.id, type: "GELEN_TELEFON", happenedAt, contactName: contactName || null, subject: "Gelen telefon görüşmesi", notes: data.notes.trim(), result: "BILGI_VERILDI" }, select: { id: true } });
    }
    await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "customer", entityId: customerId!, action: data.customerId ? "MOBILE_INCOMING_CALL_NOTE" : "MOBILE_NEW_CUSTOMER_CALL", changes: JSON.stringify({ callId: call.id, meetingId: meeting?.id || null, answered: data.answered, durationSeconds: data.durationSeconds }) } });
    const customer = await tx.customer.findFirst({ where: { id: customerId!, tenantId: user.tenantId }, select: { ownerId: true } });
    if (customer?.ownerId && customer.ownerId !== user.id) await tx.notification.create({ data: { tenantId: user.tenantId, userId: customer.ownerId, title: "Telefon görüşmesi kaydedildi", message: `${customerName} için yeni bir görüşme notu eklendi.`, kind: "CUSTOMER_CALL_NOTE", dedupeKey: `mobile-intake:${call.id}` } });
    return { customer: { id: customerId, code, name: customerName }, callId: call.id, meetingId: meeting?.id || null };
  });
  return Response.json({ ok: true, ...result }, { status: 201 });
}
