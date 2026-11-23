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
    select: { storageKey: true, originalName: true, mimeType: true, size: true, offerId: true, orderId: true, customer: { select: { ownerId: true } } },
  });
  if (!document) return Response.json({ message: "Evrak bulunamadı." }, { status: 404 });

  const user = document.offerId ? await getModuleSession("offers") : await getModuleSession("orders");
  if (!user) return Response.json({ message: "Bu evraka erişim yetkiniz yok." }, { status: 403 });
  if (!isManager(user.role) && document.customer.ownerId !== user.id) return Response.json({ message: "Evrak bulunamadı." }, { status: 404 });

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
