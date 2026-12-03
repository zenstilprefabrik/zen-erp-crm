import { readFile } from "node:fs/promises";
import path from "node:path";
import { getModuleSession, getSession, isManager } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  const { id } = await context.params;
  const document = await db.salesDocument.findFirst({
    where: { id, tenantId: session.tenantId },
    select: { storageKey: true, originalName: true, mimeType: true, size: true, offerId: true, orderId: true, order: { select: { userId: true } }, offer: { select: { userId: true } } },
  });
  if (!document) return Response.json({ message: "Evrak bulunamadı." }, { status: 404 });

  const workflowFileAccess = Boolean(document.orderId && ["PRODUCTION", "PRODUCTION_WORKER", "QUALITY", "ASSEMBLY", "SITE_CHIEF", "TECHNICAL_OFFICE", "COSTING", "ACCOUNTING", "SHIPPING"].includes(session.role));
  const user = workflowFileAccess ? session : document.offerId ? await getModuleSession("offers") : await getModuleSession("orders");
  if (!user) return Response.json({ message: "Bu evraka erişim yetkiniz yok." }, { status: 403 });
  if (["PRODUCTION", "PRODUCTION_WORKER", "QUALITY", "ASSEMBLY", "SITE_CHIEF", "TECHNICAL_OFFICE", "COSTING", "ACCOUNTING", "SHIPPING"].includes(user.role)) {
    if (!document.orderId) return Response.json({ message: "Bu evraka erişim yetkiniz yok." }, { status: 403 });
  }
  const ownerId = document.offer?.userId || document.order?.userId;
  if (!workflowFileAccess && !isManager(user.role) && ownerId !== user.id) return Response.json({ message: "Evrak bulunamadı." }, { status: 404 });

  const root = path.resolve(process.cwd(), "storage", "sales");
  const target = path.resolve(root, document.storageKey);
  if (!target.startsWith(`${root}${path.sep}`)) return Response.json({ message: "Evrak yolu geçersiz." }, { status: 400 });
  try {
    const content = await readFile(target);
    return new Response(content, { headers: {
      "Content-Type": document.mimeType,
      "Content-Length": String(document.size),
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(document.originalName)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    } });
  } catch {
    return Response.json({ message: "Evrak dosyası bulunamadı." }, { status: 404 });
  }
}
