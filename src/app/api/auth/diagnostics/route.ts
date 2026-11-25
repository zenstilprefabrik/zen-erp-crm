import { diagnoseSession } from "@/lib/auth";

export async function GET(request: Request) {
  const result = await diagnoseSession();
  const forwardedProtocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const requestHttps = forwardedProtocol ? forwardedProtocol === "https" : new URL(request.url).protocol === "https:";

  let message = "Oturum geçerli görünüyor. /api/auth/me yanıtı ile karşılaştırma için teşhis sonucu oluşturuldu.";
  if (!result.cookiePresent) message = "Tarayıcı oturum çerezini sunucuya göndermiyor. Aynı HTTPS alan adında deneyin; Secure çerez ayarını kontrol etmek gerekir.";
  else if (!result.secretConfigured) message = "Sunucudaki SESSION_SECRET eksik veya çok kısa. Coolify ortam değişkenini kontrol edin.";
  else if (result.signatureValid === false) message = "Oturum çerezi var ancak imzası doğrulanmıyor. SESSION_SECRET farklı olabilir veya eski oturum çerezi kalmış olabilir.";
  else if (result.databaseReadable === false) message = `Oturum doğrulandı ancak veritabanı kullanıcı kaydını okuyamadı. Kod: ${result.databaseErrorCode}.`;
  else if (result.userFound === false) message = "Oturum imzası geçerli ancak kullanıcı bu veritabanında bulunamadı.";
  else if (result.accountActive === false) message = "Kullanıcı hesabı pasif durumda.";
  else if (result.tenantActive === false) message = "Firmanın hesabı pasif durumda.";

  return Response.json({ ...result, requestHttps, secureCookieExpected: process.env.NODE_ENV === "production", message }, { headers: { "Cache-Control": "private, no-store" } });
}
