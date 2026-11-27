import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";
import { PURCHASE_MATERIAL_CATEGORIES } from "@/lib/purchasing";

const schema = z.object({
  description: z.string().trim().min(2).max(500),
  category: z.enum(PURCHASE_MATERIAL_CATEGORIES),
  unit: z.string().trim().min(1).max(40),
  unitPrice: z.coerce.number().positive().max(1_000_000_000),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getModuleSession("purchasing");
  if (!user) return Response.json({ message: "Satın alma modülüne erişiminiz yok." }, { status: 403 });
  const { id } = await context.params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "Malzeme açıklamasını, kategorisini, birimini ve pozitif birim fiyatını kontrol edin." }, { status: 400 });
  const previous = await db.purchaseMaterial.findFirst({ where: { id, tenantId: user.tenantId } });
  if (!previous) return Response.json({ message: "Malzeme bulunamadı." }, { status: 404 });
  const material = await db.purchaseMaterial.update({ where: { id }, data: { ...parsed.data, priceEnteredByName: user.name } });
  await db.auditLog.create({
    data: { tenantId: user.tenantId, userId: user.id, entity: "purchase-material", entityId: material.id, action: "PRICE_UPDATED", changes: JSON.stringify({ oldPrice: previous.unitPrice, newPrice: material.unitPrice, description: material.description, category: material.category, unit: material.unit }) },
  });
  return Response.json({ material });
}

