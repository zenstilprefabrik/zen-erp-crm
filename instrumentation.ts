
import { jwtVerify } from "jose";
import type { Instrumentation } from "next";

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const cookieHeader = request.headers.cookie;
    const rawCookie = Array.isArray(cookieHeader) ? cookieHeader.join("; ") : cookieHeader || "";
    const token = rawCookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("zen_crm_session="))?.slice("zen_crm_session=".length);
    let tenantId: string | null = null; let userId: string | null = null;
    const key = process.env.SESSION_SECRET;
    if (token && key && key.length >= 32) {
      const { payload } = await jwtVerify(decodeURIComponent(token), new TextEncoder().encode(key)).catch(() => ({ payload: {} as Record<string, unknown> }));
      if (typeof payload.tenantId === "string") tenantId = payload.tenantId;
      if (typeof payload.sub === "string") userId = payload.sub;
    }
    const source = error instanceof Error ? `${error.name}: ${error.message}` : "İşlem sırasında beklenmeyen hata oluştu";
    const safeMessage = source.replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, "[e-posta]").replace(/\b\d{10,}\b/g, "[numara]").slice(0, 1000);
    const stack = error instanceof Error ? error.stack?.replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, "[e-posta]").slice(0, 8000) : null;
    const { db } = await import("@/lib/db");
    await db.systemError.create({ data: { reference: `HATA-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, tenantId, userId, module: context.routePath.split("/").filter(Boolean)[0] || "uygulama", route: `${request.method} ${request.path.split("?")[0]}`, message: safeMessage, stack } });
  } catch { /* Failure logging must not break request handling. */ }
};
