import { readFile } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { getModuleSession } from "@/lib/auth";

const canManage = (role: string) => role === "ADMIN" || role === "PURCHASING";

export async function GET(_request: Request, context: { params: Promise<{ id: string; fileId: string }> }) {
  const user = await getModuleSession("purchase-requests");
  if (!user) return Response.json({ message: "Sipariş talepleri modülüne erişiminiz yok." }, { status: 403 });
  const { id, fileId } = await context.params;
  const file = await db.purchaseRequestFile.findFirst({
    where: {
      id: fileId,
      tenantId: user.tenantId,
      purchaseRequestId: id,
      ...(canManage(user.role) ? {} : { purchaseRequest: { requesterId: user.id } }),
    },
  });
  if (!file) return Response.json({ message: "Dosya bulunamadı veya erişim yetkiniz yok." }, { status: 404 });

  const root = path.resolve(process.cwd(), "storage", "purchase-requests");
  const target = path.resolve(root, file.storageKey);
  if (!target.startsWith(`${root}${path.sep}`)) return Response.json({ message: "Dosya yolu geçersiz." }, { status: 400 });
  try {
    const content = await readFile(target);
    return new Response(content, {
      headers: {
        "Content-Type": file.mimeType,
        "Content-Length": String(file.size),
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return Response.json({ message: "Dosya bulunamadı." }, { status: 404 });
  }
}
