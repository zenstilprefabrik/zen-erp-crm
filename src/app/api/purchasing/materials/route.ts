import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";
import { PURCHASE_MATERIAL_CATEGORIES } from "@/lib/purchasing";
import { randomBytes } from "node:crypto";

const schema = z.object({
  description: z.string().trim().min(2).max(500),
  category: z.enum(PURCHASE_MATERIAL_CATEGORIES),
  unit: z.string().trim().min(1).max(40),
  unitPrice: z.coerce.number().positive().max(1_000_000_000),
});

export async function GET() {
  const user = await getModuleSession("purchasing");
  if (!user) return Response.json({ message: "Satın alma modülüne erişiminiz yok." }, { status: 403 });
  const materials = await db.purchaseMaterial.findMany({
    where: { tenantId: user.tenantId },
    orderBy: [{ updatedAt: "desc" }, { description: "asc" }],
    select: { id: true, code: true, description: true, category: true, unit: true, unitPrice: true, priceEnteredByName: true, createdAt: true, updatedAt: true },
  });
  return Response.json({ materials }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getModuleSession("purchasing");
  if (!user) return Response.json({ message: "Satın alma modülüne erişiminiz yok." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "Malzeme açıklamasını, kategorisini, birimini ve pozitif birim fiyatını kontrol edin." }, { status: 400 });
  const material = await db.purchaseMaterial.create({
    data: {
      ...parsed.data,
      tenantId: user.tenantId,
      code: `MZL-${randomBytes(10).toString("hex").toUpperCase()}`,
      priceEnteredByName: user.name,
    },
  });
  await db.auditLog.create({
    data: { tenantId: user.tenantId, userId: user.id, entity: "purchase-material", entityId: material.id, action: "CREATED", changes: JSON.stringify({ code: material.code, description: material.description, category: material.category, unit: material.unit, unitPrice: material.unitPrice }) },
  });
  return Response.json({ material }, { status: 201 });
}

