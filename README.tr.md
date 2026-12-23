<p align="center"><img src="docs/logo.svg" width="112" alt=""></p>

# Xbox Kütüphanem

[English](README.md) · **Türkçe** · [简体中文](README.zh-CN.md)

<p align="center">
  <a href="https://github.com/darkmehmet/xbox-library-metacritic/releases/latest"><img alt="Son sürümü indir" src="https://img.shields.io/badge/%C4%B0ndir-Son%20s%C3%BCr%C3%BCm-22b45a?style=for-the-badge&logo=googlechrome&logoColor=white" height="40"></a>
</p>

Bu Chrome eklentisi **Xbox kütüphanenizi** getirir: satın aldığınız her oyunu ve oynadığınız Game Pass ile ücretsiz oyunları. Her oyuna **Metacritic kullanıcı puanını ve Metascore'u**, **HowLongToBeat sürelerini** ve **kendi oynama sürenizle başarımlarınızı** ekler. Kütüphaneyi bunlara göre sıralayıp süzebilir, inceleyebilirsiniz. Ayrıca ne tür bir oyuncu olduğunuzu eğlenceli şekilde analiz eden bir **İstatistikler** sayfası var.

Her şey tarayıcınızda çalışır. Sunucu, ek hesap ya da API anahtarı gerekmez.

![Genel görünüm](docs/screenshots/overview-tr.png)

<sub>Ekran görüntüleri 464 oyunluk gerçek bir kütüphaneden alındı. Burada kapak resimleri yerine renkli yer tutucular var; uygulamada gerçek Xbox kapakları görünür.</sub>

## Kurulum
1. **[Son sürüm](https://github.com/darkmehmet/xbox-library-metacritic/releases/latest)** sayfasında **Assets** bölümünden `xbox-library-metacritic-<sürüm>.zip` dosyasını indirin. Hazır paket yoksa **Source code (zip)** seçeneğini kullanın. ZIP dosyasını ayrı bir klasöre çıkarın.
2. Chrome'da `chrome://extensions` sayfasını açın ve sağ üstten **Geliştirici modu**nu açın.
3. **Paketlenmemiş öğe yükle** düğmesine basın ve `manifest.json` dosyasını içeren klasörü seçin. Hazır pakette bu dosya arşivden çıkan klasördedir. Kaynak kodda `src/` klasörüne, eski sürümlerde ise ana klasöre bakın.
4. Araç çubuğundaki eklenti simgesine tıklayın. Uygulama kendi penceresinde açılır.
5. Uygulama İngilizce açılır. Sağ üstteki **EN / TR / 中文** düğmeleriyle veya Ayarlar'dan İngilizce, Türkçe ya da Basitleştirilmiş Çince seçebilirsiniz. Seçiminiz hatırlanır.

**Güncelleme:** Yeni sürümü aynı klasöre koyun, sonra `chrome://extensions` sayfasında eklentinin ⟳ düğmesine basın. Klasör değişirse eklenti kimliği de değişebilir. Daha önce depo kökünden yüklediyseniz güncellemeden önce ⋯ menüsünden bir yedek indirin, `src/` klasörünü yükleyin, yedeği geri yükleyin ve Xbox'a yeniden bağlanın. Verilerinizi kontrol edene kadar eski eklentiyi kaldırmayın.

## Xbox hesabını bağlama
1. **Xbox ile bağlan** düğmesine basın. Yeni sekmede `play.xbox.com` açılır.
2. Microsoft hesabınızla oturum açık değilse giriş yapın.
3. Eklenti oturumu kendiliğinden fark eder, sekmeyi kapatır ve listeyi getirir. Ardından puanlar ve süreler arka planda yüklenir.

İlk yükleme biraz sürer. Metacritic hızlıdır, ama HowLongToBeat'e sınırını aşmamak için yaklaşık saniyede bir istek gider. Xbox oturumu yaklaşık bir gün geçerlidir. Süresi dolunca **Xbox'tan yenile**'ye basmanız yeterli.

Hesap bağlamak istemezseniz **Liste yapıştır** sekmesinden oyun adlarını alt alta yazabilirsiniz. Bu adlar yazdığınız gibi kalır.

Dil değiştiğinde Xbox oyun adları ve kapakları seçtiğiniz dilde arka planda yüklenir. Çeviri yoksa özgün ad veya kapak gösterilir. Oturumunuz sona erdiyse oynama geçmişinizdeki oyunlar için **Xbox'tan yenile**'ye basın. Puanlar, süreler, notlar ve eşleşmeler tüm dillerde ortaktır.

## Neler var
- **Ana ekran şeridi:** Listenin üstünde şunlar var:
  - günün saatine göre bir karşılama;
  - **Günün oyunu**: her gün oynamadığın iyi oyunlardan biri, neden seçildiğiyle birlikte;
  - **aylık hedef**: halkalı bir ilerleme göstergesi, hedefe ulaşınca konfeti;
  - **Biliyor muydun?** bilgileri;
  - **Bugün geçmişte**: geçmiş yıllarda bugün satın aldığın oyunlar.

  Tek tıkla daraltılabiliyor.
- **Liste ve ızgara görünümü:**
  - Sıralama: kullanıcı puanı, Metascore, kendi puanınız, oy sayısı, süre, çıkış yılı, oynama süreniz, son oynama ya da satın alma tarihi.
  - Filtreler: cihaz, sahiplik, tür, puan (6+ … 9+), 100+ oy, süre (10+ … 100+ saat ve "en çok … saat").
- **Oynadım / oynamadım:**
  - Ayarlar'da bir oyunun ne zaman "oynanmış" sayılacağını seçebilirsiniz (varsayılan: en az 2 saat ya da başarımların %1'i).
  - ⋯ menüsünden verdiğiniz işaretler her zaman bu kuralın önüne geçer.
  - ♡ ile oyunları "Sonra oyna" listesine ekleyebilirsiniz.
- **Oyun ayrıntı paneli:** Bir oyuna tıklayınca açılır. İçinde:
  - puanlar ve oynama sürenizin HowLongToBeat süreleriyle karşılaştırması;
  - başarımlar, satın alma ve son oynama tarihleri;
  - kütüphanenizdeki benzer oyunlar;
  - oyuna **1–10 arası kendi puanınız** ve size özel **notunuz**.
- **Ne oynasam?** (ya da **R** tuşu): Slot makinesi gibi döner ve oynamadığınız tüm oyunlardan ya da yalnızca sonra oyna listenizden, puanı yüksek oyunları daha sık seçen rastgele bir öneri yapar. Sonra oyna listesindeki oyunlar biraz daha sık çıkar. Ruh hâli seçebilirsiniz: kısa bir şey, uzun macera, gizli cevher ya da klasik.
- **İstatistikler:**
  - oyuncu tipiniz (13 tip), seviye ve XP;
  - not ve belgeli oyuncu karnesi;
  - eğlenceli gerçekler;
  - kütüphane hunisi ve backlog hesaplayıcı;
  - puan dağılımı, oyuncu–eleştirmen grafiği ve **sizin puanlarınızla kalabalığın karşılaştırması**;
  - saatlerinizin nereye gittiği, HowLongToBeat karşılaştırmaları ve başarımlar;
  - 14 kütüphane ödülü;
  - **ilişkiler** (puan, uzunluk, çıkış yılı, popülerlik ve oynama süreniz arasındaki korelasyonlar, yorumlarıyla);
  - dönemler, alışveriş geçmişi, son 24 ay, türler, satın alma ile Game Pass karşılaştırması, cihazlar ve seriler;
  - size özel "sıradaki oyun" önerileri.
- **Gizleme:** İlgilenmediğiniz oyunları gizleyebilirsiniz. Xbox yenilemesinde de gizli kalırlar. İşlemi hemen geri alabilir ya da Ayarlar'dan hepsini geri getirebilirsiniz.
- **Yedek:** ⋯ menüsünden işaretlerinizi, puanlarınızı, notlarınızı ve ayarlarınızı JSON olarak yedekleyip geri yükleyebilirsiniz. Xbox oturum anahtarı yedeğe asla girmez. CSV dışa aktarma da var.
- **Kısayollar:** **/** arama, **R** ne oynasam, **S** istatistikler, **Esc** kapat.
- **Kendi penceresinde açılır.** Pencerenin boyutu ve yeri hatırlanır.

### Masaüstü kısayolu (Windows)
Kaynak kod klasöründe `scripts/Create-Desktop-Shortcut.bat` dosyasına çift tıklayın. Betik, `src/` klasöründen yüklediğiniz Chrome profilini bulur ve masaüstüne, Başlat menüsüne "Xbox Kütüphanem" kısayolu ekler. Başka bir klasörden yüklediyseniz istendiğinde `chrome://extensions` sayfasındaki eklenti kimliğini girin. Görev çubuğuna sabitlemek için uygulamayı kısayoldan açın ve görev çubuğundaki simgeye sağ tıklayıp "Görev çubuğuna sabitle"yi seçin.

## Ekran görüntüleri
| | |
|---|---|
| ![İstatistikler](docs/screenshots/stats.png) | ![Ayrıntı paneli](docs/screenshots/details.png) |
| ![Oyuncu ve eleştirmen](docs/screenshots/stats-players-vs-critics.png) | ![Ödüller](docs/screenshots/stats-awards.png) |

Diğer ekran görüntüleri için [İngilizce README](README.md) dosyasına bakın.

## Gizlilik
- Oyun listeniz, puanlar, işaretleriniz, notlarınız ve Xbox oturum anahtarınız yalnızca bu tarayıcıda (`chrome.storage.local`) saklanır.
- İstekler yalnızca Microsoft'un Xbox ve mağaza sunucularına, `backend.metacritic.com`'a ve `howlongtobeat.com`'a gider. Analitik ya da üçüncü taraf sunucu yoktur.
- ⋯ → **Tüm verileri sıfırla** her şeyi siler.

## Kısıtlar
Bu proje gayriresmîdir. Microsoft, Xbox, Metacritic ya da HowLongToBeat ile bir bağlantısı yoktur. Bu hizmetlerin hiçbiri bu veriler için açık bir API sunmuyor. Eklenti, sitelerin kendi kullandığı veri uçlarını okuyor. Bunlardan biri değişirse uygulamanın bir kısmı çalışmayabilir.

Oyun adları üç farklı hizmette eşleştirildiği için arada yanlış eşleşme olabilir. Şüpheli eşleşmeler **≈** ile işaretlenir; örneğin mağazadaki yeni bir oyun 2005 öncesine ait bir Metacritic sayfasıyla eşleşmişse. Böyle bir durumda ⋯ → **Metacritic eşleşmesini düzelt** ile doğru sayfanın adresini yapıştırın.

## Geliştirme
Eklentiyi doğrudan kaynak klasöründen yükleyebilirsiniz. Node 18 veya daha yeni bir sürümle `npm test` testleri çalıştırır. `npm run build` kaynakları denetler ve `manifest.json` içindeki sürüm numarasıyla `dist/` altında yüklenebilir bir klasör ve dağıtım için bir ZIP dosyası oluşturur. `npm install` gerekmez. Paketleme için Windows'ta sistemin `tar.exe` aracı, macOS ve Linux'ta `zip` kullanılır. Ayrıntılar için [README.md](README.md) dosyasına bakın.

**Sürüm yayımlama:** GitHub Actions, dallara gönderilen değişikliklerde ve çekme isteklerinde `npm test` ve `npm run build` komutlarını çalıştırır. Yeni bir sürüm için `src/manifest.json` ve `package.json` dosyalarındaki `version` değerlerini güncelleyin, değişiklikleri kaydedin ve ilgili commit'i etiketleyip etiketi gönderin (örneğin `git tag v3.5.1` ve `git push origin v3.5.1`). `vX.Y.Z` biçimindeki etiket her iki dosyadaki sürümle eşleşmelidir. Kontroller geçince GitHub, otomatik oluşturulan sürüm notları ve kuruluma hazır ZIP dosyasıyla birlikte sürümü yayımlar.

Lisans: [MIT](LICENSE)
