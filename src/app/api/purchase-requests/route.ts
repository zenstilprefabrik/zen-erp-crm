import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";
import { parseTRDate } from "@/lib/dates";
import { PURCHASE_MATERIAL_CATEGORIES } from "@/lib/purchasing";
import { preparePurchaseRequestFiles, removePurchaseRequestFiles, storePurchaseRequestFiles } from "@/lib/purchase-request-files";

const schema = z.object({
  materialName: z.string().trim().min(2).max(180),
  category: z.enum(PURCHASE_MATERIAL_CATEGORIES),
  quantity: z.coerce.number().positive().max(1_000_000),
  unit: z.string().trim().min(1).max(30),
  neededBy: z.string().optional(),
  details: z.string().trim().max(2000).optional(),
});

const canManage = (role: string) => role === "ADMIN" || role === "PURCHASING";

export async function GET(request: Request) {
  const user = await getModuleSession("purchase-requests");
  if (!user) return Response.json({ message: "Sipariş talepleri modülüne erişiminiz yok." }, { status: 403 });
  const status = new URL(request.url).searchParams.get("status");
  const requests = await db.purchaseRequest.findMany({
    where: {
      tenantId: user.tenantId,
      ...(status && ["PENDING", "REVIEWING", "ORDERED", "RECEIVED", "REJECTED", "CANCELLED"].includes(status) ? { status } : {}),
    },
    include: {
      requester: { select: { id: true, name: true } },
      files: { select: { id: true, originalName: true, mimeType: true, size: true, createdAt: true }, orderBy: { createdAt: "asc" } },
      notes: { include: { author: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } },
    },
    orderBy: [{ createdAt: "desc" }],
    take: 200,
  });
  return Response.json({ requests, canManage: canManage(user.role) }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getModuleSession("purchase-requests");
  if (!user) return Response.json({ message: "Sipariş talepleri modülüne erişiminiz yok." }, { status: 403 });
  const form = await request.formData().catch(() => null);
  if (!form) return Response.json({ message: "Talep formu okunamadı." }, { status: 400 });
  const parsed = schema.safeParse({
    materialName: form.get("materialName"),
    category: form.get("category"),
    quantity: form.get("quantity"),
    unit: form.get("unit"),
    neededBy: form.get("neededBy") || "",
    details: form.get("details") || "",
  });
  if (!parsed.success) return Response.json({ message: "Malzeme, kategori, miktar ve birim bilgilerini kontrol edin." }, { status: 400 });

  let preparedFiles;
  try { preparedFiles = await preparePurchaseRequestFiles(form.getAll("files")); }
  catch (error) { return Response.json({ message: error instanceof Error ? error.message : "Dosyalar doğrulanamadı." }, { status: 400 }); }

  let neededBy: Date | null = null;
  try { if (parsed.data.neededBy) neededBy = parseTRDate(parsed.data.neededBy); }
  catch { return Response.json({ message: "İstenen teslim tarihini kontrol edin." }, { status: 400 }); }

  const recipients = await db.user.findMany({
    where: { tenantId: user.tenantId, active: true, role: { in: ["PURCHASING", "ADMIN"] } },
    select: { id: true, role: true },
  });
  const data = parsed.data;
  let storedFiles: Awaited<ReturnType<typeof storePurchaseRequestFiles>> = [];
  let created;
  try {
  created = await db.$transaction(async (tx) => {
    const purchaseRequest = await tx.purchaseRequest.create({
      data: {
        tenantId: user.tenantId,
        requesterId: user.id,
        materialName: data.materialName,
        category: data.category,
        quantity: data.quantity,
        unit: data.unit,
        neededBy,
        details: data.details?.trim() || null,
      },
    });
    storedFiles = await storePurchaseRequestFiles(preparedFiles, user.tenantId, purchaseRequest.id);
    if (storedFiles.length) await tx.purchaseRequestFile.createMany({
      data: storedFiles.map((file) => ({
        tenantId: user.tenantId,
        purchaseRequestId: purchaseRequest.id,
        uploaderId: user.id,
        originalName: file.originalName,
        storageKey: file.storageKey,
        mimeType: file.mimeType,
        size: file.size,
      })),
    });
    await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "purchase-request", entityId: purchaseRequest.id, action: "CREATED", changes: JSON.stringify({ materialName: data.materialName, category: data.category, quantity: data.quantity, unit: data.unit }) } });
    if (recipients.length) await tx.notification.createMany({
      data: recipients.map((recipient) => ({
        tenantId: user.tenantId,
        userId: recipient.id,
        title: "Yeni malzeme sipariş talebi",
        message: `${user.name}: ${data.quantity} ${data.unit} ${data.materialName}`,
        kind: "PURCHASE_REQUEST_NEW",
        dedupeKey: `purchase-request:new:${purchaseRequest.id}:${recipient.id}`,
      })),
    });
    return tx.purchaseRequest.findUniqueOrThrow({
      where: { id: purchaseRequest.id },
      include: {
        requester: { select: { id: true, name: true } },
        files: { select: { id: true, originalName: true, mimeType: true, size: true, createdAt: true }, orderBy: { createdAt: "asc" } },
      },
    });
  });
  } catch (error) {
    await removePurchaseRequestFiles(storedFiles);
    throw error;
  }
  return Response.json({ request: created }, { status: 201 });
}
