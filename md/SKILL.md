# SKILL.md — e-erp geliştirme ve işletim becerileri

## Bu becerinin amacı

e-erp üzerinde özellik geliştirme, hata inceleme, yetki kontrolü, iş akışı düzenleme ve dağıtım hazırlama isteklerinde kullanılır. Kodun kaynağı `E:\SAAS`; üretim kullanıcı verisi hedefi değildir.

## Tetiklenme koşulları

- CRM/ERP menüsü, müşteri, teklif, görüşme, sipariş, üretim, malzeme fiyatı veya malzeme talebi değişikliği.
- Giriş, oturum, firma/tenant erişimi veya rol yetkisi sorunu.
- Prefabrik üretim iş akışı, üretim planı, bildirim/e-posta ayarı isteği.
- Android çağrı sonrası not uygulaması veya firma sunucusuna bağlanma isteği.
- GitHub/Coolify dağıtım zincirini inceleme veya değiştirme isteği.

## Doğrulanmış proje ve dağıtım bağlamı

- Yerel çalışma alanı: `E:\SAAS`; GitHub kaynağı `zenstilprefabrik/zen-erp-crm`, `main` dalı (son kontrolde).
- Kullanıcının hedefi: aynı kaynak kodun GitHub üzerinden Coolify ile iki siteye dağıtılması: `uygulama.e-teknikofis.com` → `63.183.160.178`; `crm.zenstil.com.tr` → `18.198.187.35`.
- Son Coolify incelemesinde yalnızca bir sunucu (`localhost`, Coolify sunucusu) kayıtlıydı; uygulamanın kaynağı GitHub `main`, tanımlı alan adı yalnızca `uygulama.e-teknikofis.com` idi. İkinci IP'ye deployment doğrulanmadı. Herhangi bir dağıtım öncesi bu durumu yeniden kontrol et.
- İlk sitenin incelenen dağıtımında Prisma SQLite kullanıldı; dosya `file:/app/storage/e-erp.db`, Coolify kalıcı mount noktası `/app/storage`, volume adı `gggllaq9uancenmf5cx5tu6l-e-erp-data` idi. İkinci sitede aynı teknoloji/path/volume bulunduğu kanıtlanmış değildir.
- Hedeflenen veri kuralı: üretim verisi her sitenin kendi uzak sunucusunda kalmalı; geliştirme klasörü bu kayıtların kaynağı olmamalı. İki site için bağımsız veri depoları ve kalıcı disk eşlemesi doğrulanmadan bu hedefin tamamlandığını bildirme.

## Uygulamanın konuşmada belirlenen becerileri

### CRM kayıtları ve müşteri kartı

- Müşteri alanları: firma/müşteri adı, telefon, e-posta, adres, T.C. kimlik no veya vergi no.
- Müşteri kartında görüşmeler (telefon, müşteri ziyareti, ofis ziyareti; konu, tarih, açıklama), aksiyonlar, teklifler ve müşterinin siparişleri görünür.
- Teklif, sipariş, takip işi ve görüşme pencerelerindeki müşteri seçicisi yazılan birkaç karakterle arama yapar.
- Üst genel arama, uygulamanın ürettiği kodları da bulur ve kodun bağlı olduğu süreci açar.
- Siparişe ürün kalemleri/fiyatları, ürün tipi, termin tarihi, avans ve ödeme yöntemi ile sözleşme belgeleri girilebilir.

### Sipariş, üretim ve roller

- Konuşmada tanımlanan ürün aileleri: konteyner, prefabrik, çelik ev, şehir mobilyası, ağır çelik yapı ve malzeme kalemleri.
- Konteyner alt türleri: ofis, yatakhane, yemekhane, güvenlik, WC, duş, WC-duş, depo, mobil konteyner, konut ve büfe. Konteyner ölçüleri girilebilir.
- Sipariş ayrıntıları satış temsilcisine görünür; üretim personeli müşteri ve ücret bilgilerini göremez. Satış temsilcisi başka satış temsilcisinin siparişini göremez.
- Super Admin her şeye müdahale edebilir. Firma yöneticisi firma içi personel ve kayıt yönetimi yetkilerine sahiptir.
- Konuşmada yer alan rol adları: Super Admin, Yönetici/Firma Yöneticisi, Satıcı/Satış Temsilcisi, Muhasebe, Teknik Ofis, Satınalma, Üretim, Kalite Kontrol, Montaj Birimi, Sevk Birimi, Şantiye Şefi, Üretim Personeli, Bölüm Müdürü. Bazı rollerin tam izin matrisi `[EKLENECEK / NETLEŞTİRİLECEK]`.
- Prefabrik iş akışındaki revize aşamalar:
  1. Teknik ofis; sorun varsa satış temsilcisine döner, düzeltmeden sonra teknik ofise gelir.
  2. Maliyet kontrolü; sorun varsa satış temsilcisine döner, düzeltmeden sonra maliyet kontrolüne gelir.
  3. Muhasebe avans kontrolü; sorun varsa satış temsilcisine döner, düzeltmeden sonra muhasebeye gelir.
  4. Satınalma; sorun varsa satış temsilcisine döner, düzeltmeden sonra satınalmaya gelir.
  5. Malzeme siparişi verildi.
  6. Malzemeler teslim alındı.
  7. Beton fotoğrafı: satış temsilcisi fotoğrafı yükler; ardından süreç üretim sırasına geçer.
  8. Üretim sırası.
  9. Üretimde: üretim planı tamamlanmadan kalite kontrole geçilmez.
  10. Kalite kontrol: personel ürün fotoğrafı ekleyebilir.
  11. Muhasebe kalan ödeme onayı.
  12. Satış sevk onayı.
  13. Montajcı tahsis onayı.
  14. Sevk ve yükleme.
  15. Müşteri aracına yüklendi.
  16. Montaj yapılıyor.
  17. Kalite kontrol.
  18. Tamamlandı.
- Kalite kontrol onayı verilmezse üretime dönüş istenmiştir. İkinci kalite kontrolün ayrıntılı geçişi ve tüm sipariş tiplerine uygulama kapsamı `[EKLENECEK / NETLEŞTİRİLECEK]`.
- Üretim planında önceden zorunlu satırlar yerine “iş kalemi ekle” yaklaşımı kullanılır; çoklu kalem eklenebilir. Konuşmada listelenen kalemler: Panel üretimi, Makas üretimi, Aşık üretimi, Sıhhi Tesisat malzemeleri, Elektrik Tesisat Malzemeleri, Kaplamalar, yalıtımlar, diğer işler, toparlama kalemleri.
- Üretim ve montaj kayıtlarında işi yapan personel ile başlangıç ve bitiş saatleri tutulması istenmiştir. Görev katalogları:
  - Prefabrik fabrika: Panel üretimi, Makas üretimi, Aşık üretimi.
  - Prefabrik saha montajı: Panel montajı, çatı montajı, çatı kaplaması, elektrik tesisatı, sıhhi tesisat, kapı montajı, pencere montajı, iki katlı üründe ara kat ve merdiven montajı, asma tavan, vitrifiye, iç boya, dış boya; siparişte varsa zemin kaplaması, şap ve mobilya.
  - Konteyner fabrika: Şase imalatı ve boyası, panel/kapı/pencere montajı, tavan montajı ve yalıtımı, çatı kaplaması, elektrik ve sıhhi tesisat, vitrifiye, zemin kaplaması; varsa yükseltilmiş çatı imalatı; ek çatıda makas, mapa, çatı sacı, saçak ve mahya işleri.
  - Konteyner saha montajı: Konteyner birleştirme; varsa çatı makası, çatı sacı, saçak ve mahya; iki katlıysa sahanlık ve merdiven; varsa sahanlık korkuluğu; iç birleşim elemanları.
- İlk genel sipariş akışında sipariş tipi (M, F, S, MA) ve nakliyenin şirkete/müşteriye ait olmasına göre sevk ve montaj yolu tarif edilmiştir. Sonradan verilen 18 aşamalı prefabrik akışıyla çakışan bir rota değişikliği yapılacaksa sipariş tipi eşlemesini `[EKLENECEK / NETLEŞTİRİLECEK]` olarak netleştir.
- İş akışında ödeme bilgisi sadece yönetici, muhasebe ve satınalma rollerine görünür.
- Birim önüne yeni süreç geldiğinde hem uygulama içi hem e-posta bildirimi istenir. SMTP ayarlarının CRM ayarlarında girileceği istenmiştir; alıcı seçimi, gönderim hatası tekrarı ve bildirim saklama politikası `[EKLENECEK / NETLEŞTİRİLECEK]`.

### Satınalma ve malzeme talepleri

- Satınalma altında “Malzeme Talepleri” ve “Malzeme Fiyatları” alt menüleri bulunur.
- Malzeme kategorileri: Elektrik, Sıhhi tesisat, Doğrama, Kaplama, Yalıtım, Profil, Vida, Mobilya, Beyaz eşya ve Diğer.
- Malzeme fiyatlarında her malzeme benzersiz kod, ad, kategori, fiyat ve fiyatı giren personel bilgisiyle aranıp filtrelenebilir.
- `/purchasing` malzeme fiyatları listesinin XLSX çıktısı istenir. Her çıktı alımında mevcut satır sırası korunmalı; yeni malzeme son satıra eklenmelidir. Kalıcı sıra bilgisinin saklama yöntemi `[EKLENECEK / NETLEŞTİRİLECEK]`.
- Malzeme talepleri kalem kalem girilir. Talepte ihtiyaç/teslim tarihi, talep eden kullanıcı, süreç durumu ve ekler bulunur; satınalma yetkilisi tedarikçi/sipariş verilen kişi ve tahmini geliş tarihini girer.
- Talep açan kullanıcı kendi talebinin sipariş/teslim sürecini izler. Talepler satınalma yetkilisine bildirim olarak düşer.
- Talep sahibi dosya ekleyebilir; izin verilen türler JPG, JPEG, PDF, DWG'dir. Bütün kullanıcıların malzeme talebine not ekleyebilmesi istenmiştir.
- Talep karşılandıysa yetkili kullanıcı talebi kapatabilmelidir. “Karşılandı”/“kapalı” durumlarının izin ve yeniden açma davranışı `[EKLENECEK / NETLEŞTİRİLECEK]`.

### Telefon uygulaması

- Kullanıcı, önceki telefon uygulaması isteğini sıfırdan tanımlamıştır: telefonun mevcut arama uygulaması, rehberi, arama ekranı ve arama geçmişi değiştirilmez; yardımcı uygulamanın kendi rehberi/arama ekranı/çağrı kaydı olmaz.
- Uygulama gelen arama bittikten sonra bildirim gösterir; arayanın müşteri olup olmadığını, müşteri ise adı, soyadı, varsa firma adı ve görüşme notunu alıp CRM'e kaydetmeyi amaçlar.
- Birden fazla firma için CRM adresi, firma kısa kodu ve kullanıcı hesabı tanımlanabilmelidir. Ekrandaki açıklama parolanın kaydedilmediğini söylüyordu.
- Sunucu doğrulama/kimlik doğrulama uç noktası ve başarılı bağlantı durumu bu konuşmada kesinleşmedi: `[EKLENECEK / NETLEŞTİRİLECEK]`.

## Adım adım çalışma prosedürü

### Özellik geliştirme veya hata düzeltme

1. Kullanıcının istediği ekranı, rolü, firma kapsamını ve beklenen sonucu netleştir; belirsiz noktaları işaretle.
2. `E:\SAAS` içindeki mevcut kodu ve talimatları incele; değişiklikten önce Git çalışma ağacının durumunu kontrol et, ilgisiz değişikliği ezme.
3. Next.js kodu yazılacaksa yerel Next.js dokümanlarından doğru API ve güncel kuralı oku.
4. İş kuralı ve rol kontrolünü yalnızca arayüzde değil, veriye erişen sunucu/API yolunda da doğrula.
5. Firma kapsamı, müşteri/sipariş gizliliği ve dosya türü kısıtlarını koru.
6. Gerekli veri şeması değişikliğini migration ile uygula; üretim veritabanını yeniden oluşturma/silme.
7. Kullanıcı test istemedikçe test ekleme/çalıştırma. Kullanıcı test veya dağıtım isterse sonucu doğrula ve neyin doğrulanmadığını açıkça söyle.
8. Kısa raporda değişen dosya/özellik, davranış, doğrulama ve kalan belirsizlikleri yaz.

### Dağıtım hazırlığı veya iki siteye dağıtım

1. Önce `E:\SAAS` çalışma ağacını ve GitHub `main` kaynağını karşılaştır; push, kullanıcı açıkça istemediyse yapma.
2. Coolify’da her uygulamanın Git kaynağını, dalını, hedef sunucusunu, alan adını, portunu ve çalışma durumunu tek tek doğrula.
3. Hedefleri karıştırma: `63.183.160.178` / `uygulama.e-teknikofis.com`; `18.198.187.35` / `crm.zenstil.com.tr`.
4. Her sitenin `DATABASE_URL`, `SESSION_SECRET`, `PUBLIC_APP_URL`, dosya alanı ve volume mount'unu o sitenin ortamında kontrol et. Gizli değerleri ekrana/loga kopyalama. `SESSION_SECRET` paylaşımı yerine yeni bağımsız sır üretme gereksinimini değerlendir.
5. Coolify için ikinci sunucu SSH/Docker erişimi yoksa ilerlemeden önce kullanıcıdan işlem anında onay al; özel anahtarı, parolayı veya OTP'yi sohbetten isteme.
6. Her uygulama için kalıcı mount'u doğrula. İlk doğrulanmış mount `/app/storage` idi; diğer hedeflerde yeniden kontrol et.
7. Veri silme/reset yapma. Normal kod dağıtımında her sitenin uzak kayıtları korunmalıdır. Veri kaybı gerekiyorsa açık, güncel ve kapsamı belirli onay bekle.
8. Dağıtım sonrası hangi commit'in hangi IP/alan adına ulaştığını ve oturum açma/veritabanı sağlık kontrolünü ayrı ayrı bildir. Bir hedefi test etmek diğerini doğrulamaz.

## Girdi ve çıktı biçimi

### Beklenen girdiler

- Değiştirilecek modül/ekran ve kullanıcı rolü.
- Beklenen işlem ve sınırları (hangi firmada, hangi sipariş tipinde, hangi alanlar görünür).
- Dağıtım isteğinde site/alan adı ve hedef sunucu.
- Gerekirse hata metni, hata kodu ve hassas veri içermeyen log satırları.

### Çıktı

- Uygulama geliştirme isteği: değişen davranış ve dosyalar; test çalıştırılmadıysa bunu söyle.
- Hata incelemesi: doğrulanmış bulgu, kök neden veya netleştirilecek nokta ve uygulanmış düzeltme.
- Dağıtım isteği: her hedef için commit, alan adı, sunucu, veritabanı/volume durumu ve doğrulama sonucu.
- Belirsiz bilgi: `[EKLENECEK / NETLEŞTİRİLECEK]`.

## Örnek kullanım senaryoları

- “Karşılanan malzeme talebini kapat”: talep durumunu mevcut iş akışı kurallarına göre güncelle; notları ve denetim izlerini koru; kapatma yetkisini doğrula.
- “Prefabrik üretim planında birden fazla iş kalemi ekle”: alanı isteğe bağlı yap; kullanıcı listesindeki üretim/malzeme kalemlerini seçilebilir kıl; kalite kontrole geçiş için plan tamamlanma kuralını koru.
- “Bu sürümü iki siteye dağıt”: önce iki Coolify sunucusu ve uygulama eşlemesini doğrula; yoksa kayıtlı gibi davranma; ikinci sunucu erişimi gereken noktada onay al; veritabanı reset etme.
- “Android çağrı sonrası müşteri notu kaydedemiyor”: cihaz uygulaması, firma sunucu ayarları ve CRM API doğrulamasını ayrı incele; bağlantı uç noktası kesinleşmemişse `[EKLENECEK / NETLEŞTİRİLECEK]` olarak bildir.
