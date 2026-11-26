import { diagnoseSession } from "@/lib/auth";

export async function GET(request: Request) {
  const result = await diagnoseSession();
  const forwardedProtocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const requestHttps = forwardedProtocol ? forwardedProtocol === "https" : new URL(request.url).protocol === "https:";
  const secureCookieExpected = process.env.NODE_ENV === "production";

  let message = "Oturum geçerli görünüyor. /api/auth/me yanıtı ile karşılaştırma için teşhis sonucu oluşturuldu.";
  if (!result.cookiePresent && requestHttps && !secureCookieExpected) message = "HTTPS bağlantısı açık ancak sunucu üretim modunda çalışmıyor görünüyor. Coolify'da NODE_ENV=production ve npm start ayarlarını kontrol edin. Giriş denemesinden sonra bu tanıyı yeniden açın.";
  else if (!result.cookiePresent && !requestHttps) message = "Bu istek HTTPS üzerinden gelmedi. Canlı uygulamayı https:// adresinden açıp giriş denemesinden sonra tanıyı yeniden çalıştırın.";
  else if (!result.cookiePresent) message = "Bu istekte oturum çerezi yok. Giriş denemesinden sonra aynı HTTPS alan adında bu tanıyı yeniden açın.";
  else if (!result.secretConfigured) message = "Sunucudaki SESSION_SECRET eksik veya çok kısa. Coolify ortam değişkenini kontrol edin.";
  else if (result.signatureValid === false) message = "Oturum çerezi var ancak imzası doğrulanmıyor. SESSION_SECRET farklı olabilir veya eski oturum çerezi kalmış olabilir.";
  else if (result.databaseReadable === false) message = `Oturum doğrulandı ancak veritabanı kullanıcı kaydını okuyamadı. Kod: ${result.databaseErrorCode}.`;
  else if (result.userFound === false) message = "Oturum imzası geçerli ancak kullanıcı bu veritabanında bulunamadı.";
  else if (result.accountActive === false) message = "Kullanıcı hesabı pasif durumda.";
  else if (result.tenantActive === false) message = "Firmanın hesabı pasif durumda.";

  return Response.json({ ...result, requestHttps, secureCookieExpected, message }, { headers: { "Cache-Control": "private, no-store" } });
}
