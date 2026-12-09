# Adım 1: DDIC nesneleri (SE11)

Bu dosyadaki tüm nesneler yeni. Hepsini aynı transport'a ve aynı pakete ekleyin; paket olarak mevcut ZFIO_TELSEL nesnelerinin paketi kullanılabilir. Tablolar için ortak teknik ayarlar: teslimat sınıfı **A**, veri sınıfı **APPL1**, boyut kategorisi **0**, tamponlama **kapalı**, bakım ekranı **"Kısıtlamalı görüntüle/bakım"** (veri sadece Fiori üzerinden yazılıyor).

---

## 1.1 İletişim tercihi

### Domain `ZSD_DO_TELSEL_TERCIH`
- Veri tipi: CHAR, uzunluk 1
- Sabit değerler:

| Değer | Kısa metin |
|---|---|
| T | Telefon |
| M | Mail |
| B | Mail ve Telefon |

### Veri elemanı `ZSD_DE_TELSEL_TERCIH`
- Domain: `ZSD_DO_TELSEL_TERCIH`
- Alan etiketleri: Kısa "Tercih" · Orta "İletişim Trc." · Uzun "İletişim Tercihi" · Başlık "İletişim Tercihi"

### Tablo `ZSD_T_TELSEL_TRC`: Telsel iletişim tercihleri

| Alan | Anahtar | Veri elemanı | Açıklama |
|---|---|---|---|
| MANDT | ✔ | MANDT | |
| KUNNR | ✔ | KUNNR | Müşteri |
| PARNR | ✔ | PARNR | İlgili kişi. **`0000000000` ise müşteri düzeyindeki tercih** |
| TERCIH | | ZSD_DE_TELSEL_TERCIH | T / M / B |
| ERDAT | | ERDAT | |
| ERNAM | | ERNAM | |
| AEDAT | | AEDAT | |
| AENAM | | AENAM | |

- Yabancı anahtar: `KUNNR` → `KNA1-KUNNR` (kontrol tablosu). PARNR için yabancı anahtar **tanımlamayın**, çünkü müşteri düzeyindeki satırda değer `0000000000` ve bu KNVK'da yok.

---

## 1.2 Müşteri notları

### Veri elemanı `ZSD_DE_TELSEL_NOT_TURU`
- Önceden tanımlı tip: CHAR 18. Kasıtlı olarak `PRODH_D` kullanılmıyor, çünkü `00` (Müşteri Genel) geçerli bir ürün hiyerarşisi değeri değil.
- Alan etiketleri: Kısa "Not Türü" · Orta "Not Türü" · Uzun "Müşteri Not Türü"

### Veri elemanı `ZSD_DE_TELSEL_NOT_METIN`
- Önceden tanımlı tip: **STRING**
- Alan etiketleri: Kısa "Not" · Orta "Müşteri Notu" · Uzun "Müşteri Notu"

### Tablo `ZSD_T_TELSEL_NOT`: Telsel müşteri notları

| Alan | Anahtar | Veri elemanı | Açıklama |
|---|---|---|---|
| MANDT | ✔ | MANDT | |
| KUNNR | ✔ | KUNNR | Müşteri |
| NOT_TURU | ✔ | ZSD_DE_TELSEL_NOT_TURU | `00` = Müşteri Genel, diğerleri `UrunGrp` değeri (`UrunGrupSet` ile aynı) |
| METIN | | ZSD_DE_TELSEL_NOT_METIN | STRING |
| AEDAT | | AEDAT | Son değişiklik tarihi |
| AEZET | | AEZET | Son değişiklik saati |
| AENAM | | AENAM | Son değiştiren kullanıcı |

- Yabancı anahtar: `KUNNR` → `KNA1-KUNNR`.
- Kayıt "varsa güncelle, yoksa ekle" mantığıyla yazılıyor; her başlık için tek kayıt tutuluyor, geçmiş tutulmuyor. Not metni boş kaydedilirse satır silinecek (Adım 4'teki DPC_EXT kodu bu şekilde).

---

## 1.3 Kampanya (iki uygulama ortak kullanıyor)

### Domain `ZSD_DO_TELSEL_KMP_TURU`
- CHAR 1. Sabit değerler:

| Değer | Kısa metin |
|---|---|
| K | Kampanya |
| L | Lansman |
| O | Özel Ürün |

### Veri elemanı `ZSD_DE_TELSEL_KMP_TURU`
- Domain: `ZSD_DO_TELSEL_KMP_TURU`
- Alan etiketleri: Kısa "Tür" · Orta "Kampanya Türü" · Uzun "Kampanya Türü"

### Mevcut tablo `ZSD_T_TELSELCMPN`: yeni alan
- `KAMPANYA_TURU` alanını ekleyin; veri elemanı `ZSD_DE_TELSEL_KMP_TURU`. Tablo Z'li olduğu için append yapısı gerekmez, alan doğrudan eklenebilir.
- Etkinleştirdikten sonra mevcut kayıtlara varsayılan değer verin:
  ```abap
  UPDATE zsd_t_telselcmpn SET kampanya_turu = 'K' WHERE kampanya_turu = space.
  ```
  Bunu SE38'de tek seferlik bir rapor olarak çalıştırın veya ilk aktarımla birlikte yapın.

### Tablo `ZSD_T_TELSELCMPI`: kampanya ürünleri

| Alan | Anahtar | Veri elemanı |
|---|---|---|
| MANDT | ✔ | MANDT |
| KAMPANYA_NO | ✔ | ZSD_DE_TELSEL_KAMPANYA_NO |
| MATNR | ✔ | MATNR |

- Yabancı anahtarlar: `KAMPANYA_NO` → `ZSD_T_TELSELCMPN` (kardinalite 1:CN); `MATNR` → `MARA-MATNR`.

---

## Kontrol listesi
- [ ] `ZSD_DO_TELSEL_TERCIH`, `ZSD_DE_TELSEL_TERCIH`
- [ ] `ZSD_T_TELSEL_TRC`
- [ ] `ZSD_DE_TELSEL_NOT_TURU`, `ZSD_DE_TELSEL_NOT_METIN`
- [ ] `ZSD_T_TELSEL_NOT`
- [ ] `ZSD_DO_TELSEL_KMP_TURU`, `ZSD_DE_TELSEL_KMP_TURU`
- [ ] `ZSD_T_TELSELCMPN` + `KAMPANYA_TURU`, mevcut kayıtlar `K` olarak güncellendi
- [ ] `ZSD_T_TELSELCMPI`
- [ ] Hepsi etkinleştirildi ve transport'a eklendi

Etkinleştirmede bir uyarı veya hata çıkarsa mesajı paylaşın. Bittiğinde Adım 2'ye geçiyoruz: `ZFIO_FM_TCM_CREATE_CONTACT` düzeltmeleri.
