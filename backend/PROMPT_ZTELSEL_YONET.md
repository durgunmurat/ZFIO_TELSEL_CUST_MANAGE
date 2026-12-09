# Görev: Kampanya giriş uygulamasına (ZTELSEL_YONET) "Tür" ve "Ürün" desteği

## Bağlam

İki Fiori uygulaması aynı kampanya tablosunu kullanıyor:

- **ZTELSEL_YONET** (bu görev): Kampanya, lansman ve özel ürün duyurularının girildiği ekran.
  - Repo: https://github.com/durgunmurat/ZTELSEL_YONET
  - OData servisi `ZFIO_TELSEL_KAMPANYA_GIRIS_SRV`, entity set `KampanyaSet`.
  - Sınıflar: `ZCL_ZFIO_TELSEL_KAMPAN_DPC`, `ZCL_ZFIO_TELSEL_KAMPAN_DPC_EXT`, `ZCL_ZFIO_TELSEL_KAMPAN_MPC`.
- **ZFIO_TELSEL_CUST_MANAGE** (Çağrı Merkezi Ekranı): Bu uygulamanın değişiklikleri **tamamlandı** ve test sisteminde. Kampanyaları "Kampanya, Lansman, Özel Ürünler" panelinde **Tür / Ürün / Açıklama / Geçerlilik** sütunlu bir tabloda gösteriyor. Bu görevin kapsamında değil; ona dokunma.

Çağrı Merkezi tarafı hazır, ama tabloyu dolduracak giriş ekranı henüz tür ve ürün bilgisini almıyor. Bu yüzden Çağrı Merkezi'ndeki kampanya tablosu şu an boş geliyor ya da tür/ürün sütunları boş kalıyor. Bu görevle giriş ekranı bu iki bilgiyi de alacak.

## Veri modeli (oluşturuldu, test sisteminde aktif)

DDIC nesneleri Çağrı Merkezi görevinde oluşturuldu. **Yeniden tanımlama, olduğu gibi kullan.**

**`ZSD_T_TELSELCMPN`** (kampanya başlığı, mevcut tablo + yeni alan):

| Alan | Veri elemanı | Not |
|---|---|---|
| MANDT | MANDT | |
| KAMPANYA_NO | ZSD_DE_TELSEL_KAMPANYA_NO | anahtar |
| DATAB | DATAB | geçerlilik başlangıcı |
| DATBI | DATBI | geçerlilik bitişi |
| DESCRIPTION | (SE11'den kontrol et) | açıklama |
| ERNAM | ERNAM | |
| **KAMPANYA_TURU** | ZSD_DE_TELSEL_KMP_TURU | **yeni.** Domain `ZSD_DO_TELSEL_KMP_TURU` (CHAR1): `K` Kampanya, `L` Lansman, `O` Özel Ürün. Mevcut kayıtlar `K` ile güncellendi. |

**`ZSD_T_TELSELCMPI`** (kampanya ürünleri, yeni tablo):

| Alan | Veri elemanı | Not |
|---|---|---|
| MANDT | MANDT | anahtar |
| KAMPANYA_NO | ZSD_DE_TELSEL_KAMPANYA_NO | anahtar. Yabancı anahtar → `ZSD_T_TELSELCMPN` |
| MATNR | MATNR | anahtar. Yabancı anahtar → `MARA` |

Bir kampanyada sıfır, bir veya birden fazla ürün olabilir.

## Çağrı Merkezi tarafı veriyi nasıl okuyor (sözleşme)

Giriş ekranının yazdığı veri bu kurala uymalı. Çağrı Merkezi servisindeki `NotSet` okuması doğrudan tablolardan yapılıyor:

- `ZSD_T_TELSELCMPN` tablosundan `DATAB <= bugün <= DATBI` olan kayıtlar okunuyor.
- Tür metni `DD07T` tablosundan alınıyor (domain `ZSD_DO_TELSEL_KMP_TURU`).
- Ürünler `ZSD_T_TELSELCMPI` ve `MAKT` tablolarından okunup `"613400 MEYVELİ YĞR ÇİLEK; 614400 ..."` biçiminde birleştiriliyor.

Dolayısıyla:
- `KAMPANYA_TURU` her kayıtta dolu olmalı.
- Ürünler `ZSD_T_TELSELCMPI` tablosuna yazılmalı. Ürün bilgisini açıklama metnine gömme.
- Tarihler DATS olarak doğru yazılmalı, çünkü geçerlilik filtresi bunlara bakıyor.

## Mevcut uygulamada tespit edilen sorunlar (düzeltilecek)

- **Anahtar yanlış.** `Kampanya` entity'sinin anahtarı `Uname`. Liste `{KampanyaNo}` gösteriyor, ama yerel `localService/metadata.xml` içinde `KampanyaNo` alanı yok; gerçek servisin metadata'sını kontrol et. Silme işlemi `oModel.remove(sPath)` ile bağlam yoluna gidiyor; anahtar `Uname` olduğu için bu yol kullanıcıyı gösteriyor. Silme fonksiyon modülünün bununla ne yaptığını incele. Doğrusu şu: anahtar `KampanyaNo` olmalı, silme işlemi tek bir kampanyayı ve onun ürün satırlarını silmeli.
- **Tarih karşılaştırması metin üzerinden yapılıyor.** `onSave` içindeki `begda > endda` karşılaştırması, `getValue()` ile alınan `dd-MM-yyyy` metinleri üzerinde yapılıyor. Farklı ay ve yıllarda yanlış sonuç verir. `getDateValue()` ile Date nesnelerini karşılaştır.
- **Hata durumunda kullanıcıya bilgi verilmiyor.** `create` çağrısının `error` callback'i boş.
- **Repo derlenmiş çıktı içeriyor** (`*-dbg.js`, `Component-preload.js`, `*.map`). Kaynak olarak `-dbg` olmayan dosyaları düzenle. Derleme çıktısının yeniden üretilip üretilmeyeceğini kullanıcıya sor.

## Yapılacaklar

### Backend (`ZFIO_TELSEL_KAMPANYA_GIRIS_SRV`)
Önce kullanıcıdan şunları iste:
- `ZCL_ZFIO_TELSEL_KAMPAN_DPC` sınıfının tamamı (üretilmiş sınıf)
- SEGW'de bağlı fonksiyon modüllerinin kaynakları: oluşturma, liste, silme
- Servisin gerçek `$metadata` çıktısı

(`_DPC_EXT` sınıfı daha önce paylaşıldı, ama güncel halini yine iste.) Bunları görmeden tasarım yapma.

Hedefler:
- **`Kampanya` entity'si:** `KampanyaNo` anahtar olsun. `KampanyaTuru` ve `Urunler` alanları eklensin. İki yaklaşımı kısaca karşılaştırıp bir öneri sun:
  - `Urunler`, MATNR'lerin düz bir string olarak listelendiği bir alan olabilir.
  - Ya da `Kampanya` ile yeni bir `KampanyaUrun` entity'si arasında navigasyon kurulup deep insert yapılabilir.
- **Oluşturma:** başlık ve ürün satırları tek LUW'da yazılsın. Tür zorunlu olsun. Malzemeler MARA'da var mı diye kontrol edilsin.
- **Liste:** tür, tür metni ve ürünlerle birlikte dönsün. Ürün adları MAKT'tan (`SPRAS = sy-langu`) okunsun.
- **Silme:** `KampanyaNo` ile çalışsın; başlığı ve ürün satırlarını silsin.
- **Güncelleme (varsa):** ürün listesi değişince `ZSD_T_TELSELCMPI` tablosu "sil ve yeniden yaz" mantığıyla güncellensin.
- **RFC eşlemesi:** SEGW'deki RFC eşlemesini değiştirmek yerine yeni alanları eşlemesiz ekle ve DPC_EXT'te doldur. Çağrı Merkezi servisinde de bu yaklaşım kullanıldı ve sorunsuz çalıştı.
  - Üretilmiş metot adları 30 karakterle sınırlı; DPC_EXT'te redefine ederken SE24'teki adı kullan.
  - Bir property, ait olduğu entity type ile aynı adı taşıyamaz.
  - Yeni alanları **Nullable** yap. Tarih ve saat alanları Nullable değilse ve yanıtta boş dönerse Gateway 500 hatası veriyor.
- **Malzeme arama yardımı:** mevcut bir entity varsa onu kullan; yoksa küçük bir `MalzemeSH` entity'si ekle (MATNR, MAKTX, arama filtresi).

### Frontend (ZTELSEL_YONET)
- Giriş formuna iki alan ekle:
  - **Tür**: Select (Kampanya / Lansman / Özel Ürün), zorunlu.
  - **Ürünler**: MultiInput ve değer yardımı; boş bırakılabilir.
- Listede tür (ObjectStatus), ürünler, açıklama ve geçerlilik tarihleri görünsün.
- Yukarıdaki tarih karşılaştırması, hata mesajı ve silme anahtarı sorunlarını düzelt.
- Mevcut stile uy: onay için `sap.m.MessageBox.confirm`, bildirim için `MessageToast` kullan.

### Test
- Postman CLI cihazda kurulu. Backend bittikten sonra bir Postman koleksiyonu hazırla. Koleksiyon şunları sırayla test etsin: oluşturma (türlü ve ürünlü), liste, hatalı tür, silme ve silmeden sonra alt tablonun boşaldığının kontrolü.
  - Örnek koleksiyon: `ZFIO_TELSEL_CUST_MANAGE/backend/05_tests.postman_collection.json`. URL'leri düz string yaz, `url: { raw }` biçimini Postman CLI boş sayıyor. `$metadata` isteğinde `Accept: application/json` gönderme, 406 döner.
- Uçtan uca kontrol: giriş ekranından bugünü kapsayan bir kampanya gir. Ardından Çağrı Merkezi Ekranı'nda "Kampanya, Lansman, Özel Ürünler" panelinde tür, ürün ve tarihlerin göründüğünü kontrol et.

## Çalışma şekli
- Adım adım ilerle: önce mevcut backend'i incele ve bir plan sun. Onay gelince backend kodunu yaz, sonra frontend'e geç.
- ABAP kodlarını kullanıcı SAP'ye kendisi aktaracak. Değişen her metodu veya fonksiyon modülünü tam haliyle ver, sadece farkı verme. Her adımı numaralı bir dosya olarak kaydet (`01_...md`, `02_...abap`).
- Kod yorumlarında görev numarası olarak `PU-XXXXX` kalıbını kullan; numarayı kullanıcıdan iste.
- Commit'i yalnızca kullanıcı isteyince yap; önce ayrı bir dal aç.
