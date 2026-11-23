import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession } from "@/lib/auth";

const normalize = (value: string) => {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("0090")) digits = digits.slice(4);
  else if (digits.startsWith("90") && digits.length > 10) digits = digits.slice(2);
  else if (digits.startsWith("0") && digits.length > 10) digits = digits.slice(1);
  return digits.slice(-10);
};

export async function GET(request: Request) {
  const user = await getModuleSession("customers");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  const parsed = z.string().min(5).max(40).safeParse(new URL(request.url).searchParams.get("phone"));
  if (!parsed.success) return Response.json({ message: "Telefon numarasını kontrol edin." }, { status: 400 });
  const tail = normalize(parsed.data);
  if (tail.length < 7) return Response.json({ found: false });
  const customer = await db.customer.findFirst({
    where: { tenantId: user.tenantId, archivedAt: null, OR: [{ phone: { contains: tail } }, { alternatePhone: { contains: tail } }] },
    select: { id: true, code: true, name: true, ownerId: true, owner: { select: { name: true } } },
  });
  if (!customer) return Response.json({ found: false });
  return Response.json({ found: true, customer: { id: customer.id, code: customer.code, name: customer.name, ownerId: customer.ownerId, ownerName: customer.owner?.name || null, assignedToMe: customer.ownerId === user.id } });
}

const newCustomerSchema = z.object({
  name: z.string().trim().min(2).max(180),
  type: z.enum(["FIRMA", "SAHIS"]).default("FIRMA"),
  contactName: z.string().trim().max(120).optional(),
  phone: z.string().trim().min(5).max(40),
  notes: z.string().trim().max(2000).optional(),
  happenedAt: z.iso.datetime(),
  answered: z.boolean(),
  durationSeconds: z.number().int().min(0).max(24 * 60 * 60),
});

export async function POST(request: Request) {
  const user = await getModuleSession("customers");
  if (!user) return Response.json({ message: "CRM oturumu sona ermiş. Ayarlardan yeniden bağlanın." }, { status: 401 });
  const parsed = newCustomerSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "Müşteri bilgilerini kontrol edin." }, { status: 400 });
  const data = parsed.data;
  if (data.answered && !data.notes) return Response.json({ message: "Yanıtlanan arama için görüşme notu girin." }, { status: 400 });

  const tail = normalize(data.phone);
  if (tail.length < 7) return Response.json({ message: "Geçerli bir telefon numarası girin." }, { status: 400 });
  const duplicate = await db.customer.findFirst({
    where: { tenantId: user.tenantId, archivedAt: null, OR: [{ phone: { contains: tail } }, { alternatePhone: { contains: tail } }] },
    select: { id: true, code: true, name: true, ownerId: true, owner: { select: { name: true } } },
  });
  if (duplicate) return Response.json({ message: "Bu numara CRM’de zaten kayıtlı.", found: true, customer: { ...duplicate, ownerName: duplicate.owner?.name || null, assignedToMe: duplicate.ownerId === user.id } }, { status: 409 });

  const happenedAt = new Date(data.happenedAt);
  const result = await db.$transaction(async (tx) => {
    const year = happenedAt.getFullYear();
    const count = await tx.customer.count({ where: { tenantId: user.tenantId, code: { startsWith: `MUS-${year}-` } } });
    const customer = await tx.customer.create({
      data: {
        tenantId: user.tenantId, code: `MUS-${year}-${String(count + 1).padStart(4, "0")}`,
        name: data.name, type: data.type, contactName: data.contactName?.trim() || null,
        phone: data.phone.trim(), source: "Telefon görüşmesi", category: "POTANSIYEL", status: "YENI", ownerId: user.id,
        description: data.answered ? null : "Yeni müşteri cevapsız arama olarak kaydedildi.",
      },
      select: { id: true, code: true, name: true, type: true, contactName: true, phone: true, createdAt: true },
    });
    let meeting = null;
    let task = null;
    if (data.answered) {
      meeting = await tx.meeting.create({
        data: { tenantId: user.tenantId, customerId: customer.id, userId: user.id, type: "GELEN_TELEFON", happenedAt, contactName: data.contactName?.trim() || null, subject: "İlk telefon görüşmesi", notes: data.notes!.trim(), result: "BILGI_VERILDI" },
        select: { id: true },
      });
    } else {
      task = await tx.task.create({
        data: { tenantId: user.tenantId, customerId: customer.id, assigneeId: user.id, creatorId: user.id, title: `Yeni müşteriye geri dönüş: ${data.name}`, description: `Cevapsız gelen arama · ${data.phone}`, dueAt: new Date(), priority: "YUKSEK" },
        select: { id: true },
      });
    }
    await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "customer", entityId: customer.id, action: "MOBILE_NEW_CUSTOMER_CALL", changes: JSON.stringify({ phone: data.phone, answered: data.answered, durationSeconds: data.durationSeconds, meetingId: meeting?.id || null, taskId: task?.id || null }) } });
    return { customer, meeting, task };
  });
  return Response.json({ ok: true, ...result }, { status: 201 });
}
