import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";
import { parseTRDate } from "@/lib/dates";
import { originAllowed } from "@/lib/http-security";
import { removeSalesDocuments, storeSalesDocuments } from "@/lib/sales-document-files";

const itemSchema = z.object({
  name: z.string().trim().min(2).max(180),
  description: z.string().trim().max(1000).optional(),
  quantity: z.coerce.number().positive().max(1_000_000),
  unit: z.string().trim().min(1).max(30).default("Adet"),
  unitPrice: z.coerce.number().min(0).max(1_000_000_000),
});

const schema = z.object({
  customerId: z.string().min(1),
  date: z.string().min(1),
  validUntil: z.string().optional(),
  subject: z.string().trim().min(2).max(180),
  details: z.string().max(3000).optional(),
  items: z.array(itemSchema).min(1).max(50),
  status: z.enum(["HAZIRLANIYOR", "SUNULDU", "DEGERLENDIRILIYOR", "OLUMLU", "OLUMSUZ", "REVIZYON", "IPTAL"]).default("SUNULDU"),
  description: z.string().max(3000).optional(),
  followUpAt: z.string().optional(),
});

const documentSummary = { select: { id: true, documentType: true, originalName: true, mimeType: true, size: true, createdAt: true } } as const;

export async function GET(request: Request) {
  const user = await getModuleSession("offers");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const where = {
    tenantId: user.tenantId,
    ...(isManager(user.role) ? {} : { customer: { ownerId: user.id } }),
    ...(params.get("status") ? { status: params.get("status")! } : {}),
  };
  const [offers, total] = await Promise.all([
    db.offer.findMany({ where, include: { customer: { select: { id: true, name: true, code: true } }, user: { select: { name: true } }, items: true, documents: documentSummary }, orderBy: { date: "desc" }, take: 100 }),
    db.offer.count({ where }),
  ]);
  return Response.json({ offers, total });
}

export async function POST(request: Request) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getModuleSession("offers");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });

  let payload: unknown;
  let uploads: File[] = [];
  let offer;
  try {
    if (request.headers.get("content-type")?.includes("multipart/form-data")) {
      const form = await request.formData();
      const rawPayload = form.get("payload");
      if (typeof rawPayload !== "string") return Response.json({ message: "Teklif bilgileri eksik." }, { status: 400 });
      payload = JSON.parse(rawPayload);
      uploads = form.getAll("documents").filter((entry): entry is File => entry instanceof File && entry.size > 0);
    } else {
      payload = await request.json();
    }
  } catch {
    return Response.json({ message: "Teklif bilgileri okunamadı." }, { status: 400 });
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) return Response.json({ message: "Teklif bilgilerini kontrol edin. Tutar pozitif olmalıdır." }, { status: 400 });
  const data = parsed.data;
  const items = data.items.map((item) => ({ ...item, description: item.description || null, total: Math.round(item.quantity * item.unitPrice * 100) / 100 }));
  const amount = Math.round(items.reduce((sum, item) => sum + item.total, 0) * 100) / 100;
  if (amount <= 0) return Response.json({ message: "Teklif toplamı sıfırdan büyük olmalıdır." }, { status: 400 });
  const customer = await db.customer.findFirst({
    where: { id: data.customerId, tenantId: user.tenantId, archivedAt: null, ...(isManager(user.role) ? {} : { ownerId: user.id }) },
    select: { id: true },
  });
  if (!customer) return Response.json({ message: "Müşteri bulunamadı veya erişim yetkiniz yok." }, { status: 404 });

  let date: Date; let validUntil: Date | null = null; let followUpAt: Date | null = null;
  try {
    date = parseTRDate(data.date);
    if (data.validUntil) validUntil = parseTRDate(data.validUntil);
    if (data.followUpAt) followUpAt = parseTRDate(data.followUpAt);
  } catch {
    return Response.json({ message: "Teklif tarihlerini kontrol edin." }, { status: 400 });
  }

  let stored: Awaited<ReturnType<typeof storeSalesDocuments>> = [];
  try {
    stored = await storeSalesDocuments(uploads.map((file) => ({ file, documentType: "TEKLIF_DOSYASI" })), user.tenantId);
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "Teklif dosyaları yüklenemedi." }, { status: 400 });
  }

  try {
    const year = new Date().getFullYear();
    const count = await db.offer.count({ where: { tenantId: user.tenantId, number: { startsWith: `TEK-${year}-` } } });
    const number = `TEK-${year}-${String(count + 1).padStart(4, "0")}`;
    offer = await db.$transaction((tx) => tx.offer.create({
      data: {
        tenantId: user.tenantId, customerId: customer.id, userId: user.id, number, date, validUntil,
        subject: data.subject, details: data.details || null, amount, status: data.status,
        description: data.description || null, followUpAt,
        items: { create: items },
        documents: { create: stored.map(({ fullPath: _fullPath, ...document }) => ({ ...document, tenantId: user.tenantId, customerId: customer.id, userId: user.id })) },
      },
      include: { customer: { select: { id: true, name: true, code: true } }, user: { select: { name: true } }, items: true, documents: documentSummary },
    }));
  } catch {
    await removeSalesDocuments(stored);
    return Response.json({ message: "Teklif kaydedilemedi. Lütfen bilgileri kontrol edip tekrar deneyin." }, { status: 500 });
  }
  await db.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "offer", entityId: offer.id, action: "CREATED", changes: JSON.stringify({ number: offer.number, documentCount: stored.length }) } });
  return Response.json({ offer }, { status: 201 });
}
