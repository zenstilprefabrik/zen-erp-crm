import { createDecipheriv, createHash } from "node:crypto";
import { db } from "@/lib/db";
import { sendSmtpMail } from "@/lib/smtp";

export function decryptMailPassword(value: string) {
  const [ivText, tagText, dataText] = value.split(":");
  if (!ivText || !tagText || !dataText || !process.env.SESSION_SECRET) throw new Error("SMTP parolası çözümlenemedi.");
  const key = createHash("sha256").update(`e-erp-mail:${process.env.SESSION_SECRET}`).digest();
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(dataText, "base64url")), decipher.final()]).toString("utf8");
}

export async function mailRecipientsForStage(tenantId: string, roles: string[], ownerId?: string) {
  const roleUsers = roles.length ? await db.user.findMany({ where: { tenantId, active: true, role: { in: roles } }, select: { id: true, email: true, name: true } }) : [];
  const owner = ownerId ? await db.user.findFirst({ where: { tenantId, id: ownerId, active: true }, select: { id: true, email: true, name: true } }) : null;
  return [...new Map([...roleUsers, ...(owner ? [owner] : [])].map((item) => [item.id, item])).values()];
}

export async function notifyWorkflowByEmail(tenantId: string, orderNumber: string, stageLabel: string, roles: string[], ownerId?: string) {
  try {
    const [settings, recipients] = await Promise.all([
      db.tenantEmailSettings.findUnique({ where: { tenantId } }),
      mailRecipientsForStage(tenantId, roles, ownerId),
    ]);
    if (!settings || !recipients.length) return;
    const config = { host: settings.host, port: settings.port, security: settings.security, username: settings.username, password: decryptMailPassword(settings.password), fromName: settings.fromName, fromAddress: settings.fromAddress };
    const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");
    await Promise.allSettled(recipients.map(({ email }) => sendSmtpMail(config, email, `${orderNumber} · ${stageLabel}`, `${orderNumber} numaralı sipariş ${stageLabel} aşamasına geldi.${baseUrl ? `\n\nUygulamayı açın: ${baseUrl}/orders` : ""}`)));
  } catch (error) {
    console.error("Workflow email notification failed", error instanceof Error ? error.message : "unknown");
  }
}
