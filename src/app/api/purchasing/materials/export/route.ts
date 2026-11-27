import { db } from "@/lib/db";
import { getModuleSession } from "@/lib/auth";
import { createXlsx } from "@/lib/xlsx";

export async function GET() {
  const user = await getModuleSession("purchasing");
  if (!user) return Response.json({ message: "Satın alma modülüne erişiminiz yok." }, { status: 403 });

  const materials = await db.purchaseMaterial.findMany({
    where: { tenantId: user.tenantId },
    orderBy: { displayOrder: "asc" },
    select: { displayOrder: true, code: true, description: true, category: true, unit: true, unitPrice: true, priceEnteredByName: true, updatedAt: true },
  });
  const headers = ["Sıra", "Malzeme kodu", "Malzeme açıklaması", "Kategori", "Birim", "Birim fiyat (TL)", "Fiyatı giren", "Son fiyat tarihi"];
  const rows = materials.map((material) => [
    material.displayOrder,
    material.code,
    material.description,
    material.category,
    material.unit,
    Math.round(material.unitPrice * 100) / 100,
    material.priceEnteredByName || "—",
    material.updatedAt.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" }),
  ]);
  const workbook = createXlsx(headers, rows);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return new Response(workbook, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="malzeme-listesi-${date}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
