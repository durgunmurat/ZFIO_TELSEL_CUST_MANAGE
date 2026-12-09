# Adım 3: SEGW değişiklikleri (ZFIO_TELSEL_CUST_MANAGE_SRV_01)

**Kural:** Bu adımda eklenen hiçbir alan "Service Implementation → Map to Data Source" ile **eşlenmeyecek**. Üretilmiş DPC sadece eşlenmiş alanları dolduruyor; yeni alanlar 4. adımda DPC_EXT'te doldurulacak. Böylece mevcut fonksiyon modülü arayüzlerine ve eşlemelere dokunulmamış oluyor.

Mevcut entity'lerde dış ad (OData) ile ABAP alan adı farklı. Örnek: `idMusteri` → `MUSTERI`. Yeni entity'lerde de aynı kuralı kullanın; DPC_EXT kodu ABAP adlarına göre yazılacak.

---

## 3.1 Mevcut entity'lere yeni alanlar

| Entity | Alan (OData) | ABAP alan adı | Edm tipi | Uzunluk / Not |
|---|---|---|---|---|
| Iletisim | `Tercih` | TERCIH | Edm.String | MaxLength 1 |
| Visiting | `Tercih` | TERCIH | Edm.String | MaxLength 1 |
| Cari | `IletisimTercih` | ILETISIMTERCIH | Edm.String | MaxLength 1 |
| Not | `KampanyaTuru` | KAMPANYATURU | Edm.String | MaxLength 1 |
| Not | `KampanyaTuruTxt` | KAMPANYATURUTXT | Edm.String | MaxLength 20 (domain metni: "Kampanya" vb.) |
| Not | `Datab` | DATAB | Edm.DateTime | Precision 0, ABAP tipi DATS |
| Not | `Datbi` | DATBI | Edm.DateTime | Precision 0, ABAP tipi DATS |
| Not | `Urunler` | URUNLER | Edm.String | Uzunluk yok ("613400 MEYVELİ YĞR ÇİLEK…; 614400 …") |

Hepsi **Nullable** işaretli olsun. Mevcut alanlar `Nullable=false` olduğu için yeni alanlar boş geldiğinde sorun çıkmasın.

`Iletisim.KisiNot` alanı zaten var ama liste fonksiyon modülü bunu eşlemiyor. 4. adımda DPC_EXT'te `KNVK-PARAU` değerinden doldurulacak; burada SEGW değişikliği gerekmiyor.

---

## 3.2 Yeni entity: `IletisimTercih` → set `IletisimTercihSet`

> Entity adı `Tercih` olamaz, çünkü OData'da bir property kendi entity type'ıyla aynı adı taşıyamaz. SEGW bunu "Property name 'Tercih' is not unique in regards to the parent" hatasıyla bildiriyor.

| Alan (OData) | ABAP adı | Anahtar | Edm tipi | Uzunluk |
|---|---|---|---|---|
| `idMusteri` | MUSTERI | ✔ | Edm.String | 10 |
| `Parnr` | PARNR | ✔ | Edm.String | 10 (`0000000000` = müşteri düzeyi) |
| `Tercih` | TERCIH | | Edm.String | 1 |

- Entity set özellikleri: **Creatable** ✔, **Updatable** ✔ (ileride PUT kullanılırsa), Deletable ✗, Addressable ✔.
- Kullanılacak işlemler:
  - `GET IletisimTercihSet?$filter=idMusteri eq '...'`: müşterinin tüm tercihleri, müşteri düzeyi ve kişi düzeyi birlikte.
  - `POST IletisimTercihSet`: varsa güncelle, yoksa ekle.

## 3.3 Yeni entity: `MusteriNot` → set `MusteriNotSet`

| Alan (OData) | ABAP adı | Anahtar | Edm tipi | Uzunluk |
|---|---|---|---|---|
| `idMusteri` | MUSTERI | ✔ | Edm.String | 10 |
| `NotTuru` | NOT_TURU | ✔ | Edm.String | 18 (`00` = Müşteri Genel) |
| `Metin` | METIN | | Edm.String | uzunluk yok (STRING) |
| `Aedat` | AEDAT | | Edm.DateTime | Precision 0 |
| `Aezet` | AEZET | | Edm.Time | |
| `Aenam` | AENAM | | Edm.String | 12 |
| `AenamTxt` | AENAM_TXT | | Edm.String | 80 (kullanıcının adı soyadı; "ESRA ÖZTÜRK") |

- Entity set özellikleri: Creatable ✔, Updatable ✔, Deletable ✗, Addressable ✔.
- Kullanılacak işlemler:
  - `GET MusteriNotSet?$filter=idMusteri eq '...'`: notu olan tüm başlıklar.
  - `POST MusteriNotSet`: varsa güncelle, yoksa ekle. `Metin` boş gelirse kayıt silinir.

> Pratik yol: entity'leri **Import → DDIC Structure** ile oluşturmak yerine elle tanımlayın. `ZSD_T_TELSEL_NOT` tablosunu içe aktarırsanız `KUNNR`, `MUSTERI` adını almaz ve `METIN` alanı da sorun çıkarabilir.

---

## 3.4 Üret ve kontrol et
1. **Generate Runtime Objects**: MPC ve DPC yeniden üretilir; `_EXT` sınıfları korunur.
2. `/IWFND/MAINT_SERVICE` → servis → **Metadata önbelleğini temizle** (hem `/IWBEP/CACHE_CLEANUP` hem frontend önbelleği).
3. Tarayıcıda `…/ZFIO_TELSEL_CUST_MANAGE_SRV_01/$metadata` adresinde yeni alanların ve iki yeni entity set'in göründüğünü kontrol edin.
4. Kısa bir regresyon kontrolü: Çağrı Merkezi ekranını açın; müşteri, iletişim listesi ve kampanya paneli eskisi gibi gelmeli. Bu aşamada yeni alanlar boş döner, bu normal.

Bu aşamada `IletisimTercihSet` ve `MusteriNotSet` çağrıları "method not implemented" hatası verir; bu da normal. 4. adımda DPC_EXT'te yazılacaklar.

## Kontrol listesi
- [ ] 3.1: 8 yeni alan, eşlemesiz
- [ ] 3.2: `IletisimTercih` / `IletisimTercihSet`
- [ ] 3.3: `MusteriNot` / `MusteriNotSet`
- [ ] Üretim yapıldı, önceki DPC_EXT kodu yerinde duruyor
- [ ] `$metadata` kontrol edildi, önbellek temizlendi
