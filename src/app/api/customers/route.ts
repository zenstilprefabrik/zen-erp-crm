import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";

const customerSchema = z.object({
  name: z.string().trim().min(2).max(180), type: z.enum(["FIRMA", "SAHIS", "KAMU", "BAYI", "DIGER"]).default("FIRMA"), contactName: z.string().trim().max(120).optional(),
  phone: z.string().trim().min(1, "Telefon numarası zorunludur.").max(40), alternatePhone: z.string().trim().max(40).optional(), email: z.union([z.email(), z.literal("")]).optional(), website: z.string().trim().max(180).optional(),
  city: z.string().trim().max(100).optional(), district: z.string().trim().max(100).optional(), address: z.string().trim().max(500).optional(), postalCode: z.string().trim().max(20).optional(), country: z.string().trim().max(100).optional(),
  taxOffice: z.string().trim().max(120).optional(), taxNumber: z.union([z.literal(""), z.string().regex(/^\d{10}$/)]).optional(), identityNumber: z.union([z.literal(""), z.string().regex(/^\d{11}$/)]).optional(), source: z.union([z.enum(["Telefon görüşmesi", "Şube ziyareti", "Şantiye ziyareti", "Müşteri adresi"]), z.literal("")]).optional(), industry: z.string().trim().max(120).optional(),
  category: z.enum(["POTANSIYEL", "AKTIF", "PASIF", "ONEMLI"]).default("POTANSIYEL"), status: z.enum(["YENI", "GORUSULUYOR", "TEKLIF_VERILDI", "SIPARIS_VERILDI", "PASIF"]).default("YENI"), description: z.string().max(3000).optional(), ownerId: z.string().optional(), allowDuplicate: z.boolean().optional(),
});

const clean = (value: string | undefined) => value?.trim() || undefined;
const safeSelect = { id: true, code: true, name: true, type: true, contactName: true, phone: true, email: true, city: true, district: true, category: true, status: true, createdAt: true, owner: { select: { id: true, name: true } }, _count: { select: { meetings: true, tasks: true, offers: true } } } as const;

export async function GET(request: Request) {
  const user = await getModuleSession("customers");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const page = Math.max(1, Number(searchParams.get("page") || 1));
  const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") || 20)));
  const q = searchParams.get("q")?.trim();
  const status = searchParams.get("status");
  const city = searchParams.get("city");
  const canViewAll = isManager(user.role) || user.role === "ACCOUNTING";
  const where: Record<string, unknown> = { tenantId: user.tenantId, archivedAt: null };
  if (!canViewAll) where.ownerId = user.id;
  if (q) where.OR = ["name", "code", "contactName", "phone", "email", ...(canViewAll ? ["taxNumber"] : [])].map((field) => ({ [field]: { contains: q } }));
  if (status) where.status = status;
  if (city) where.city = city;
  const category = searchParams.get("category");
  const source = searchParams.get("source");
  const ownerId = searchParams.get("ownerId");
  if (category) where.category = category;
  if (source) where.source = source;
  if (ownerId && isManager(user.role)) where.ownerId = ownerId;
  const [total, customers] = await Promise.all([
    db.customer.count({ where }),
    db.customer.findMany({ where, select: safeSelect, orderBy: { createdAt: "desc" }, skip: (page - 1) * limit, take: limit }),
  ]);
  return Response.json({ customers, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}

export async function POST(request: Request) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getModuleSession("customers");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  if (user.role === "ACCOUNTING") return Response.json({ message: "Muhasebe rolü müşteri kayıtlarını görüntüleyebilir; kayıt ekleyemez." }, { status: 403 });
  const parsed = customerSchema.safeParse(await request.json());
  if (!parsed.success) return Response.json({ message: "Lütfen zorunlu alanları kontrol edin." }, { status: 400 });
  const data = parsed.data;
  const ownerId = isManager(user.role) ? (data.ownerId || user.id) : user.id;
  if (data.ownerId && !isManager(user.role)) return Response.json({ message: "Müşteri sorumlusu atama yetkiniz bulunmuyor." }, { status: 403 });
  if (!(await db.user.findFirst({ where: { id: ownerId, tenantId: user.tenantId, active: true }, select: { id: true } }))) return Response.json({ message: "Seçilen personel bulunamadı." }, { status: 400 });
  const phone = clean(data.phone);
  const taxNumber = clean(data.taxNumber);
  const duplicates = await db.customer.findMany({ where: { tenantId: user.tenantId, archivedAt: null, OR: [ ...(phone ? [{ phone }] : []), ...(taxNumber ? [{ taxNumber }] : []) ] }, select: { id: true, code: true, name: true, phone: true } });
  if (duplicates.length && !(data.allowDuplicate && isManager(user.role))) return Response.json({ message: "Aynı telefon veya vergi numarasıyla kayıtlar bulundu.", duplicates }, { status: 409 });
  const year = new Date().getFullYear();
  const count = await db.customer.count({ where: { tenantId: user.tenantId, code: { startsWith: `MUS-${year}-` } } });
  const code = `MUS-${year}-${String(count + 1).padStart(4, "0")}`;
  const customer = await db.customer.create({ data: { tenantId: user.tenantId, code, name: data.name, type: data.type, contactName: clean(data.contactName), phone, alternatePhone: clean(data.alternatePhone), email: clean(data.email)?.toLowerCase(), website: clean(data.website), city: clean(data.city), district: clean(data.district), address: clean(data.address), postalCode: clean(data.postalCode), country: clean(data.country) || "Türkiye", taxOffice: isManager(user.role) ? clean(data.taxOffice) : null, taxNumber: isManager(user.role) ? taxNumber : null, identityNumber: isManager(user.role) ? clean(data.identityNumber) : null, source: clean(data.source), industry: clean(data.industry), category: data.category, status: data.status, description: clean(data.description), ownerId }, select: safeSelect });
  await db.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "customer", entityId: customer.id, action: duplicates.length ? "DUPLICATE_CREATED" : "CREATED", changes: JSON.stringify({ code, name: customer.name, duplicateIds: duplicates.map((entry) => entry.id), ...(ownerId !== user.id ? { ownerId } : {}) }) } });
  return Response.json({ customer }, { status: 201 });
}
