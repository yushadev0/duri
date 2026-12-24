# Duri Mobile Gizlilik Politikası

Son güncelleme: 20 Aralık 2026 · [English](PRIVACY.md)

Bu, Windows için [Duri](https://github.com/yushadev0/duri)'nin yardımcı uygulaması **Duri Mobile**'ın
(App Store ve Google Play'deki adıyla "Duri") gizlilik politikasıdır. Uygulamayı **yushadev0**
geliştirir, kaynak kodu herkese açıktır.

**Kısaca:** hesap yok, reklam yok, izleme yok, bize ait bir sunucu yok. Telefonun kendi
bilgisayarınla şifreli konuşur. Uygulama geliştiriciye hiçbir şey göndermez. Başka şirketlere giden iki şey var: açarsan hava
durumu ve Android'de eşleştirme kodunu okuyan Google kütüphanesinin kullanım verisi.

## Telefonunla bilgisayarın arasında kalanlar

Uygulama, bilgisayarındaki Duri'ye kendi ağın ya da bir USB kablosu üzerinden bağlanır. İlk selamlaşmadan sonraki her şey
ikisi arasında uçtan uca şifrelidir ve araya başka bir sunucu girmez.

- **Bilgisayardan telefona, gösterilmek için:** çalan şarkı (adı, sanatçısı, kapağı, sözleri), ses
  düzeyleri, ses çıkaran uygulamaların adları ve simgeleri, ses çıkışları, bilgisayarın ne kadar
  meşgul olduğu, Deck düğmelerinin adları ve açtıysan Claude Code, Codex ve Gemini CLI
  izin istekleri. İzin istekleri
  komut ve dosya içeriği barındırabilir. Yalnızca bellekte tutulurlar.
- **Telefondan bilgisayara:** bilgisayarda tanıyıp kaldırabilmen için cihazın model adı ve rastgele
  bir kimlik, bir de dokundukların.
- **Dosyalar, yalnızca senin gönderdiklerin:** seçtiğin ya da Duri'ye paylaştığın fotoğraf ve dosyalar
  bilgisayarına, İndirilenler › Duri klasörüne gider. Bilgisayardan gönderdiklerin de telefona gelir.

## Uygulamanın telefonunda sakladıkları

- Bağlantının anahtarları, bilgisayarının adı ve adresleri; sistemin korumalı alanında (iOS'ta
  Anahtar Zinciri, Android'de Keystore ile şifreli).
- Deck'in düzeni, düğmelerinin adları, seçtiğin şehirler, ayarların ve seçtiysen arka plan fotoğrafının bir kopyası. Telefonunun kendi yedeği (iCloud ya da Google)
  bunları içerebilir.
- Bilgisayarının gönderdiği dosyalar, sen uygulamadaki listeden kaldırana kadar. Fotoğraflar'a, Dosyalar'a
  ya da İndirilenler'e kaydettiğin kopyaları oradan silersin.

## Kamera

Yalnızca bilgisayarının gösterdiği eşleştirme kodunu okumak için kullanılır. Görüntüler kaydedilmez,
bir yere gönderilmez.

Android'de kodu, telefonun üzerinde, Google'ın ML Kit kütüphanesi okur. ML Kit kendisi Google'a teşhis
ve kullanım verisi gönderir: cihaz modeli ve sistem sürümü, uygulamanın adı ve sürümü, kuruluma özel
bir kimlik ve performans ölçümleri. Görüntüyü göndermez. Bkz.
[ML Kit'in topladıkları](https://developers.google.com/ml-kit/android-data-disclosure) ve
[Google'ın gizlilik politikası](https://policies.google.com/privacy).

## Fotoğraflar

Yalnızca arka plan yapmak ya da bilgisayarına göndermek için seçtiklerin. Telefonun kendi fotoğraf
seçicisinden seçersin, uygulama başka bir fotoğrafını görmez. Arka plan telefonda kalır, gönderdiklerin
yalnızca bilgisayarına gider. Gelen bir fotoğrafı kaydettiğinde uygulama onu arşivine ekler, gerisini göremez.

## Konum ve hava durumu

Hava durumu isteğe bağlıdır. Uygulama **yaklaşık** konumunu yalnızca bulunduğun yerin hava durumunu
açtığında ister ve yalnızca uygulamayı kullanırken alır. Bunun yerine şehir de seçebilirsin, o zaman
konum kullanılmaz.

- Konum telefonda 10 km kadar yuvarlanır, sonra tahmini almak için
  [Open-Meteo](https://open-meteo.com)'ya (OpenMeteo GmbH, İsviçre) gönderilir. Şehir seçtiysen
  şehrin koordinatları gönderilir.
- Şehir ararken yazdığın metin Open-Meteo'ya gönderilir.
- Yerin adını göstermek için yuvarlanmış konum, telefonun Apple ya da Google tarafından işletilen
  kendi adres hizmetine verilir.

Her web hizmeti gibi Open-Meteo da IP adresini görür. Açıklamasına göre, IP adresi ve koordinat
içerebilen kayıtları 90 gün tutar ve kişilerle ilişkilendirmez. Bkz.
[koşulları ve gizlilik politikası](https://open-meteo.com/en/terms).

## Şarkı sözleri

Sözleri telefon değil, bilgisayarındaki Duri arar. Bilgisayar şarkının adını, sanatçısını, albümünü
ve süresini [LRCLIB](https://lrclib.net)'e gönderir.

## Bize yazarsan

[Duri'nin destek sayfasındaki](https://yusa.app/duri/support/) formu kullanmak isteğe bağlıdır, form uygulamanın parçası
değildir. E-posta adresin, mesajın ve eklersen adınla dosyaların geliştiricinin Gmail kutusuna e-postayla
gider, yani Google da bunları işler. Yalnızca sana cevap vermek ve bildirdiğin sorunu çözmek için kullanılır. Sitenin
sunucusu bunları iletir, kopyasını tutmaz; her web sunucusu gibi IP adreslerini kaydeder. Aynı
yoldan istersen mesajların silinir.

## Yapmadıklarımız

Geliştirici verilerini toplamaz, satmaz, paylaşmaz. Uygulamada geliştiriciye ait bir analiz ya da
reklam aracı yoktur.

## Saklama ve silme

Bize yazmadıysan geliştiricide sana ait bir veri yoktur, silinecek bir şey de olmaz. Senin tarafında:

- Uygulamanın ayarlarındaki **Bu Bilgisayarı Unut**, bilgisayarı ve adreslerini telefondan siler. Bilgisayarda
  Duri'nin Ayarlar › Duri Mobile bölümündeki **Kaldır** da telefonu oradan siler.
- Uygulamayı silmek ayarlarını da siler. iOS bağlantı anahtarlarını bundan sonra da Anahtar
  Zinciri'nde tutabilir; eşleşmeyi geçersiz kılmak için önce **Bu Bilgisayarı Unut**'u kullan ve
  telefonu bilgisayardan kaldır.
- Konum erişimini telefonun ayarlarından istediğin zaman kapatabilirsin.

Open-Meteo'daki ya da Google'daki veriler için yukarıdaki bağlantılardan onlara ulaşabilirsin.

## Çocuklar

Uygulama çocuklara yönelik değildir.

## Değişiklikler ve iletişim

Bu politikadaki değişiklikler bu sayfada yayımlanır, geçmişi depoda durur. Soruların için
[bize yazabilir](https://yusa.app/duri/support/) ya da [issue açabilirsin](https://github.com/yushadev0/duri/issues).
Issue'lar herkese açıktır, oraya kişisel bilgilerini yazma.
