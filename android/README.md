# Zen ERP Telefon — Android uygulaması

Bu uygulama Android’in varsayılan telefon uygulaması rolüyle çalışır. Arama ekranı, numara çevirme, gelen aramayı cevaplama/reddetme ve görüşmeyi bitirme işlevleri vardır. Ses kaydı ve mikrofon izni kullanılmaz.

## Telefonda ilk kurulum

1. `ZenERP-Telefon.apk` dosyasını Redmi Note 14’e aktarın ve yükleyin.
2. Uygulamayı açıp Android sorusunda **Zen ERP Telefon’u varsayılan telefon uygulaması** seçin.
3. Çağrı geçmişi ve bildirim izinlerini verin.
4. CRM adresini girip satış temsilcisi hesabınızla bağlanın.

Arama bittiğinde CRM’de bulunan müşteri için not kaydetme veya cevapsız aramaya geri dönüş görevi seçenekleri gösterilir. Numara CRM’de yoksa “Bu müşteri miydi?” sorusu açılır. “Müşteri değil” seçimi numarayı CRM’e göndermez; yalnızca telefondaki **Müşteri dışı aramalar** listesinde gösterir. Müşteri seçilirse CRM müşteri kartı açılır; yeni kaydı temsilcinin bilgileriyle tamamlaması istenir. Müşterinin başka bir satış temsilcisine atanmış olması halinde not o temsilciye bildirilir.

## CRM bağlantısı

Uygulama CRM’e HTTPS üzerinden bağlanır. Şirket ağı içinde geçici kullanım için özel yerel IP adresine HTTP de kabul edilir; telefon ve CRM bilgisayarı aynı Wi-Fi’da olmalıdır. HTTP bağlantısında kullanıcı adı, parola ve CRM verileri yerel ağ üzerinden şifrelenmeden taşınabilir. İnternet üzerinden kullanımda HTTPS adresi kullanın.

Uygulama şu API işlemlerini kullanır: `/api/mobile/login`, `/api/mobile/customer`, `/api/mobile/calls` ve müşteri oluşturmak için `/api/customers`.

## APK derleme

`Build APK.bat`, JDK 17+, Android SDK 36 ve Gradle Wrapper gerektirir. Derleme başarılı olunca APK bu klasörde `ZenERP-Telefon.apk` adıyla oluşur. `READ_CALL_LOG` kısıtlı bir Android iznidir; Android’in varsayılan telefon uygulaması rolü istenmeden bu izne başvurulmaz.
