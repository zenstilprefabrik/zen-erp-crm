# Zen ERP CRM

Zen ERP için Türkçe müşteri ilişkileri yönetimi uygulaması.

## Hızlı başlatma

1. Bilgisayarda Node.js 20.9 veya üzeri bulunmalıdır.
2. `Start CRM.bat` dosyasına çift tıklayın.
3. Kurulum bitince tarayıcıda `http://localhost:3000` adresini açın.
4. İlk açılışta firma ve yönetici hesabınızı oluşturun.

İlk çalıştırmada uygulama paketleri yüklenir, güvenli yerel ayarlar hazırlanır ve veritabanı tabloları otomatik oluşturulur. Firma bilgileri ve CRM kayıtları `prisma/dev.db` dosyasında; müşteri dosyaları `storage/customers` klasöründe saklanır.

## Güvenli ayarlar

İlk çalıştırma `.env` dosyasına rastgele oturum anahtarı üretir. Bu dosyayı paylaşmayın veya GitHub'a yüklemeyin. Firma yöneticisi, ilk kurulum sihirbazında belirlenen e-posta ve parola ile giriş yapar.

## Başlıca ekranlar

- Genel Bakış, Müşteriler ve müşteri kartları
- Görüşmeler, Yapılacak İşler ve Teklif Takibi
- Müşteri Dışı Aramalar
- Raporlar ve CRM Ayarları
- Personel, roller, toplu müşteri devri ve hata kayıtları
- Ayrı Super Admin paneli ile firmaları ve firma erişimlerini yönetme

## Super Admin kurulumu

Super Admin, firma yöneticisi hesabından ayrıdır. İlk çalıştırmada `.env` dosyası oluşturulduktan sonra CRM sunucusunu durdurup proje klasöründe `npm run superadmin:create` komutunu çalıştırın. İsim, e-posta ve parolayı terminalde girin; parola ekranda gösterilmez. CRM’i yeniden başlatıp `/super-admin/login` adresinden giriş yapın. Panelden firmaları ve ilk firma yöneticisi hesabını oluşturabilir, firmaların erişimini durdurup yeniden açabilirsiniz.

## Android Telefon uygulaması

Android uygulaması, varsayılan telefon uygulaması olarak kurulduğunda çağrı sonrası müşteri tanıma ve görüşme notu akışını sağlar. Kurulum ve CRM bağlantısı için [Android yönergelerine](android/README.md) bakın. GitHub Actions her ana dal güncellemesinde kurulabilir APK üretir.

Veri değişiklikleri firma kimliğiyle sınırlandırılır. Müşteri silme yerine arşivlenir. Yedekleme için uygulamayı durdurup `prisma/dev.db` ve `storage/customers` içeriğini güvenli bir yedek konumuna kopyalayın.

## Geliştirici komutları

- `npm run dev` — geliştirme sunucusu
- `npm run build` — üretim derlemesi
- `npm run start` — üretim sunucusu
- `npm run lint` — kod denetimi
- `npm run db:migrate` — geliştirme veritabanına migration oluşturur ve uygular
- `npm run db:setup` — mevcut migration'ları uygular
- `npm run db:studio` — veritabanı kayıtlarını görsel olarak inceleme aracı

Uygulama Node.js sunucusu gerektirir. Standart statik PHP hosting/cPanel planında tek başına çalışmaz. Canlıya açmadan önce HTTPS, PostgreSQL'e geçiş, merkezi yedekleme, dosya zararlı yazılım taraması ve e-posta bildirim ayarları tamamlanmalıdır.
