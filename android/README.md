# e-erp Telefon

e-erp Telefon, Android’in varsayılan telefon uygulaması olarak çalışacak yeni bir uygulamadır. Arama, rehber araması ve arama geçmişi alt menüde üç sekme olarak yer alır. Gelen ve giden arama ekranı sistemin telefon arama servisiyle çalışır. Uygulama ses kaydı yapmaz.

## İlk kurulum

1. `e-erp-Telefon.apk` dosyasını telefona yükleyin.
2. Uygulamayı açın ve istendiğinde varsayılan telefon uygulaması olarak e-erp Telefon’u seçin.
3. Ayarlar’dan arama geçmişi, kişiler, rehbere yazma ve bildirim izinlerini verin.
4. Ayarlar’da CRM adresini ve satış temsilcisi giriş bilgilerini girin. Aynı Wi-Fi ağındaki CRM sunucusuna bağlanırken bilgisayarın yerel IP adresini kullanın; `localhost` telefonda çalışmaz.

CRM’de ve rehberde bulunmayan bir numaradan gelen arama tamamlanınca kullanıcıya bu aramanın yeni müşteri olup olmadığı sorulur. “Müşteri değil” seçilirse numara CRM’e gönderilmez. Yeni müşteride şahıs adı/soyadı veya firma bilgisiyle görüşme notu CRM’e kaydedilir ve numara telefon rehberine eklenir. CRM’de numara zaten varsa tekrar müşteri oluşturulmaz; mevcut müşteri/sorumlu bilgisi gösterilir.

## CRM bağlantısı

Uygulama `/api/mobile/login`, `/api/mobile/customer` ve `/api/mobile/calls` uç noktalarını kullanır. Yeni müşteri ve ilk görüşme notu aynı istekte `/api/mobile/customer` adresine gönderilir. Yerel IP üzerinde HTTP yalnızca şirket ağı için kullanılabilir; herkese açık sunucuya bağlanırken HTTPS kullanın.

## APK derleme

`Build APK.bat`, JDK 17, Android SDK 36 ve Gradle Wrapper kullanır. Başarılı derlemede APK `android/e-erp-Telefon.apk` konumuna kopyalanır.
