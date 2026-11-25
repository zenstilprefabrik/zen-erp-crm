import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";

const schema = z.object({
  description: z.string().trim().min(2).max(500),
  unit: z.string().trim().min(1).max(40),
  unitPrice: z.coerce.number().positive().max(1_000_000_000),
});

export async function GET() {
  const user = await getModuleSession("purchasing");
  if (!user) return Response.json({ message: "Satın alma modülüne erişiminiz yok." }, { status: 403 });
  const materials = await db.purchaseMaterial.findMany({
    where: { tenantId: user.tenantId },
    orderBy: [{ updatedAt: "desc" }, { description: "asc" }],
    select: { id: true, description: true, unit: true, unitPrice: true, createdAt: true, updatedAt: true },
  });
  return Response.json({ materials }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getModuleSession("purchasing");
  if (!user) return Response.json({ message: "Satın alma modülüne erişiminiz yok." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "Malzeme açıklaması, birimi ve pozitif birim fiyatını kontrol edin." }, { status: 400 });
  const material = await db.purchaseMaterial.create({ data: { ...parsed.data, tenantId: user.tenantId } });
  await db.auditLog.create({
    data: { tenantId: user.tenantId, userId: user.id, entity: "purchase-material", entityId: material.id, action: "CREATED", changes: JSON.stringify({ description: material.description, unit: material.unit, unitPrice: material.unitPrice }) },
  });
  return Response.json({ material }, { status: 201 });
}
