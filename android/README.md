# e-erp Arama Takibi

Bu Android uygulaması varsayılan telefon uygulamasının yerine geçmez. Telefonun mevcut arama ekranını, rehberini veya arama geçmişi ekranını içermez. Yalnızca gelen aramayı algılar; arama bittikten sonra "Bu arayan müşteri mi?" bildirimi gösterir.

Kullanıcı "Evet, müşteri" derse etkin firma bağlantısındaki CRM'de telefon numarasını arar. Kayıt varsa mevcut müşteriye görüşme notu ekler. Kayıt yoksa ad, soyad ve isteğe bağlı firma adıyla yeni müşteri oluşturup notu kaydeder. "Hayır" seçilirse arama bilgisi CRM'e gönderilmeden telefondan silinir. Çağrı verisi sunucuya gönderilene veya silinene kadar Android Keystore ile şifrelenmiş uygulama alanında tutulur.

## Firma bağlantısı

1. CRM yöneticisinden CRM ana adresini (ör. `https://crm.firma.com`), firma kısa kodunu ve kullanıcı hesabınızı alın.
2. Uygulamayı açın, **Firma sunucusu ekle** seçeneğine dokunun.
3. Sunucu adresi, firma kısa kodu, e-posta ve parolayı girerek doğrulayın. Parola telefonda saklanmaz; firma erişim anahtarı Android Keystore ile şifreli saklanır.
4. Birden fazla firma profili ekleyebilir, aktif firmayı değiştirebilir veya bağlantıyı kaldırabilirsiniz. Gelen çağrı başladığında seçili olan firma, o çağrının CRM hedefi olarak sabitlenir.
5. Uygulama için **Telefon durumunu**, **Arama kaydını** ve **Bildirimleri** açın. Android sürümüne göre bildirim izni ayrıca sorulabilir.

## Android çağrı izni ve dağıtım

Arama bitişini ve arayan numarayı güvenilir biçimde eşlemek için uygulama `READ_PHONE_STATE` ve sadece son gelen/yanıtsız çağrının temel alanlarını almak üzere `READ_CALL_LOG` iznini kullanır. Uygulama arama geçmişi ekranı oluşturmaz, aramaları arka planda CRM'e yüklemez ve "müşteri değil" yanıtında veriyi göndermez.

Android `READ_CALL_LOG` iznini kısıtlı izin olarak değerlendirir. APK'yı telefona kopyalayıp yüklemek her cihazda bu izni açmaya yetmeyebilir. İznin kullanılacağı dağıtım yolunun Android/Google Play kurallarına uygun olması ve gerekiyorsa kurumsal/izinli yükleyici tarafından izin için allowlist yapılması gerekir. Play Store'da yayınlama, Google Play incelemesine ve kurumsal CRM kullanım koşullarının kabulüne tabidir. İzin verilmediyse uygulama bildirim akışını tamamlayamaz.

Telefon numarası gizliyse veya operatör tarafından iletilmediyse kullanıcı numarayı elle yazabilir. Arama durumu yayını üretici/Android sürümüne göre kısıtlanıyorsa cihaz üzerinde ayrıca doğrulama gerekir.

## CRM tarafı

Uygulama firma/kullanıcı girişi için `/api/mobile/tenant` ve `/api/mobile/login`, müşteri eşleştirme ve kayıt için `/api/mobile/call-intake` uç noktalarını kullanır. Girişte firma kısa kodu zorunludur; bu, aynı sunucuda bulunan farklı firmaların hesaplarını birbirinden ayırır. CRM tarafında güncel uygulama sürümünün dağıtılmış olması gerekir.

İnternet üzerindeki CRM adreslerinde HTTPS kullanın. HTTP bağlantısı yalnızca `localhost` veya özel şirket ağı adreslerine kabul edilir.

## Derleme

`Build APK.bat`, JDK 17 ve Android SDK 36 ile debug APK oluşturur. Android derleyicisi/SDK hazırsa `android\e-erp-Arama-Takibi.apk` çıktısını üretir. Bu debug imzalı APK mağaza dağıtımı için kullanılmamalıdır.
