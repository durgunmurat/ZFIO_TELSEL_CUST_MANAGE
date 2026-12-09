*======================================================================*
* Adım 4: ZCL_ZFIO_TELSEL_CUS_01_DPC_EXT
*
* Bu dosyada iki bölüm var:
*   A) Sınıf TANIMI: mevcut definition kısmının yerine geçer
*   B) Yeni ve değişen metotların UYGULAMALARI
*      Mevcut ve değişmeyen metotlar (CREATE_DEEP_ENTITY, EXECUTE_ACTION,
*      GET_API_TOKEN, ILETISIMSET_GET_ENTITY, NOTMAILSET_GET_ENTITY,
*      ODEMESET_GET_ENTITY, SIPARISSET_GET_ENTITY) olduğu gibi kalır.
*      CARISET_GET_ENTITY bu dosyadaki haliyle DEĞİŞTİRİLİR.
*
* Ön koşullar (3. adımın düzeltilmiş hali):
*   - Cari.IletisimTercih (Latin I), ABAP adı ILETISIMTERCIH
*   - MusteriNot anahtarları: idMusteri + NotTuru
*   - ABAP alan adları 03_SEGW.md'deki gibi: MUSTERI, PARNR, TERCIH,
*     NOT_TURU, METIN, AEDAT, AEZET, AENAM, AENAM_TXT, KAMPANYATURU,
*     KAMPANYATURUTXT, DATAB, DATBI, URUNLER
*   - DATAB, DATBI, AEDAT: DATS · AEZET: TIMS · METIN: STRING
*
* Üretilmiş metot adları 30 karakter sınırı yüzünden kısaltılmış olabilir.
* IletisimTercihSet için beklenen adlar:
*   ILETISIMTERCIHSE_GET_ENTITYSET / ILETISIMTERCIHSE_CREATE_ENTITY
* (ReportReqDateSHSet → REPORTREQDATESHS_* ile aynı kural). Farklıysa
* ZCL_ZFIO_TELSEL_CUS_01_DPC'deki adları kullanın.
*
* Görev no: PU-XXXXX (numarayı verirseniz değiştiririm)
*======================================================================*


*----------------------------------------------------------------------*
* A) SINIF TANIMI
*----------------------------------------------------------------------*
class ZCL_ZFIO_TELSEL_CUS_01_DPC_EXT definition
  public
  inheriting from ZCL_ZFIO_TELSEL_CUS_01_DPC
  create public .

public section.

  methods /IWBEP/IF_MGW_APPL_SRV_RUNTIME~CREATE_DEEP_ENTITY
    redefinition .
  methods /IWBEP/IF_MGW_APPL_SRV_RUNTIME~EXECUTE_ACTION
    redefinition .
protected section.

  methods GET_API_TOKEN
    returning
      value(RV_TOKEN) type STRING .

  methods CARISET_GET_ENTITY
    redefinition .
  methods ILETISIMSET_GET_ENTITY
    redefinition .
  methods NOTMAILSET_GET_ENTITY
    redefinition .
  methods ODEMESET_GET_ENTITY
    redefinition .
  methods SIPARISSET_GET_ENTITY
    redefinition .
*/ PU-XXXXX yeni tasarım
  methods ILETISIMSET_GET_ENTITYSET
    redefinition .
  methods ILETISIMSET_CREATE_ENTITY
    redefinition .
  methods ILETISIMSET_DELETE_ENTITY
    redefinition .
  methods VISITINGSET_GET_ENTITY
    redefinition .
  methods VISITINGSET_CREATE_ENTITY
    redefinition .
  methods NOTSET_GET_ENTITYSET
    redefinition .
  methods ILETISIMTERCIHSE_GET_ENTITYSET
    redefinition .
  methods ILETISIMTERCIHSE_CREATE_ENTITY
    redefinition .
  methods MUSTERINOTSET_GET_ENTITYSET
    redefinition .
  methods MUSTERINOTSET_CREATE_ENTITY
    redefinition .
private section.

  types:
    tt_trc TYPE SORTED TABLE OF zsd_t_telsel_trc WITH UNIQUE KEY kunnr parnr .

  constants GC_PARNR_MUSTERI type PARNR value '0000000000' ##NO_TEXT.

  methods GET_FILTER_KUNNR
    importing
      !IO_TECH_REQUEST_CONTEXT type ref to /IWBEP/IF_MGW_REQ_ENTITYSET
    returning
      value(RV_KUNNR) type KUNNR .
  methods READ_TERCIH
    importing
      !IV_KUNNR type KUNNR
    returning
      value(RT_TRC) type TT_TRC .
  methods SAVE_TERCIH
    importing
      !IV_KUNNR type KUNNR
      !IV_PARNR type PARNR
      !IV_TERCIH type ZSD_DE_TELSEL_TERCIH
    raising
      /IWBEP/CX_MGW_BUSI_EXCEPTION .
  methods DEFAULT_TERCIH
    importing
      !IV_TELEFON type CSEQUENCE
      !IV_EMAIL type CSEQUENCE
    returning
      value(RV_TERCIH) type ZSD_DE_TELSEL_TERCIH .
  methods GET_USER_NAME
    importing
      !IV_UNAME type SYUNAME
    returning
      value(RV_NAME) type STRING .
  methods RAISE_ERROR
    importing
      !IV_MESSAGE type CSEQUENCE
    raising
      /IWBEP/CX_MGW_BUSI_EXCEPTION .
ENDCLASS.


*----------------------------------------------------------------------*
* B) UYGULAMALAR: yeni ve değişen metotlar
*    (CLASS ... IMPLEMENTATION içine eklenir)
*----------------------------------------------------------------------*

*======================================================================*
* CARISET_GET_ENTITY: DEĞİŞTİ (müşteri iletişim tercihi eklendi)
*======================================================================*
  METHOD cariset_get_entity.
    DATA(lt_keys) = io_tech_request_context->get_keys( ).
    DATA lv_kunnr TYPE kunnr.

    TRY.
        lv_kunnr = lt_keys[ name = 'MUSTERI' ]-value.
      CATCH cx_sy_itab_line_not_found.
    ENDTRY.
    IF lv_kunnr IS NOT INITIAL.
      DATA lt_list TYPE zfio_tt_tcm_cari_detail.
      lv_kunnr = |{ lv_kunnr ALPHA = IN }|.
      CALL FUNCTION 'ZFIO_FM_TCM_GET_CARI_DETAIL'
        EXPORTING
          iv_kunnr = lv_kunnr
        TABLES
          et_list  = lt_list.
      DATA(ls_list) = VALUE #( lt_list[ 1 ] OPTIONAL ).
      MOVE-CORRESPONDING ls_list TO er_entity.
      er_entity-musteri = ls_list-kunnr.

*/ PU-XXXXX müşteri düzeyindeki iletişim tercihi
      SELECT SINGLE tercih FROM zsd_t_telsel_trc
        INTO @er_entity-iletisimtercih
        WHERE kunnr = @lv_kunnr
          AND parnr = @gc_parnr_musteri.
    ENDIF.
  ENDMETHOD.


*======================================================================*
* ILETISIMSET_GET_ENTITYSET: tercih ve kişi notu eklenir
*======================================================================*
  METHOD iletisimset_get_entityset.
    super->iletisimset_get_entityset(
      EXPORTING
        iv_entity_name           = iv_entity_name
        iv_entity_set_name       = iv_entity_set_name
        iv_source_name           = iv_source_name
        it_filter_select_options = it_filter_select_options
        is_paging                = is_paging
        it_key_tab               = it_key_tab
        it_navigation_path       = it_navigation_path
        it_order                 = it_order
        iv_filter_string         = iv_filter_string
        iv_search_string         = iv_search_string
        io_tech_request_context  = io_tech_request_context
      IMPORTING
        et_entityset             = et_entityset
        es_response_context      = es_response_context ).

    CHECK et_entityset IS NOT INITIAL.

    DATA lv_kunnr TYPE kunnr.
    lv_kunnr = et_entityset[ 1 ]-musteri.
    lv_kunnr = |{ lv_kunnr ALPHA = IN }|.

    DATA(lt_trc) = read_tercih( lv_kunnr ).

*   kişi notu (KNVK-PARAU): liste fonksiyon modülü bu alanı eşlemiyor
    SELECT parnr, parau FROM knvk
      INTO TABLE @DATA(lt_parau)
      WHERE kunnr = @lv_kunnr.

    DATA lv_parnr TYPE parnr.
    LOOP AT et_entityset ASSIGNING FIELD-SYMBOL(<ls_ent>).
      lv_parnr = <ls_ent>-parnr.

      <ls_ent>-tercih = VALUE #( lt_trc[ kunnr = lv_kunnr parnr = lv_parnr ]-tercih OPTIONAL ).
      IF <ls_ent>-tercih IS INITIAL.
        <ls_ent>-tercih = default_tercih( iv_telefon = <ls_ent>-telefon
                                          iv_email   = <ls_ent>-email ).
      ENDIF.

      <ls_ent>-kisinot = VALUE #( lt_parau[ parnr = lv_parnr ]-parau OPTIONAL ).
    ENDLOOP.
  ENDMETHOD.


*======================================================================*
* ILETISIMSET_CREATE_ENTITY: kişi eklenirken (Type = I) tercih yazılır
*   Favori (U) ve favoriden çıkarma (R) olduğu gibi super'e gider.
*======================================================================*
  METHOD iletisimset_create_entity.
    DATA ls_input TYPE zcl_zfio_telsel_cus_01_mpc=>ts_iletisim.
    DATA lv_kunnr TYPE kunnr.
    DATA lv_parnr_yeni TYPE parnr.

    io_data_provider->read_entry_data( IMPORTING es_data = ls_input ).
    lv_kunnr = ls_input-musteri.
    lv_kunnr = |{ lv_kunnr ALPHA = IN }|.

    IF ls_input-type = 'I' AND ls_input-tercih IS NOT INITIAL.
      IF ls_input-tercih NA 'TMB'.
        raise_error( 'Geçersiz iletişim tercihi.' ).
      ENDIF.
      IF ( ls_input-tercih = 'T' OR ls_input-tercih = 'B' ) AND ls_input-telefon IS INITIAL.
        raise_error( 'İletişim tercihi telefon içeriyor; telefon numarası giriniz.' ).
      ENDIF.
      IF ( ls_input-tercih = 'M' OR ls_input-tercih = 'B' ) AND ls_input-email IS INITIAL.
        raise_error( 'İletişim tercihi mail içeriyor; mail adresi giriniz.' ).
      ENDIF.
    ENDIF.

*   yeni PARNR'ı bulmak için önceki kişiler
    SELECT parnr FROM knvk INTO TABLE @DATA(lt_once) WHERE kunnr = @lv_kunnr.

    super->iletisimset_create_entity(
      EXPORTING
        iv_entity_name          = iv_entity_name
        iv_entity_set_name      = iv_entity_set_name
        iv_source_name          = iv_source_name
        it_key_tab              = it_key_tab
        io_tech_request_context = io_tech_request_context
        it_navigation_path      = it_navigation_path
        io_data_provider        = io_data_provider
      IMPORTING
        er_entity               = er_entity ).

    IF ls_input-type = 'I'.
      SELECT parnr FROM knvk INTO TABLE @DATA(lt_sonra) WHERE kunnr = @lv_kunnr.
      LOOP AT lt_sonra INTO DATA(ls_sonra).
        IF NOT line_exists( lt_once[ parnr = ls_sonra-parnr ] ).
          lv_parnr_yeni = ls_sonra-parnr.
          EXIT.
        ENDIF.
      ENDLOOP.

      IF lv_parnr_yeni IS NOT INITIAL.
        DATA(lv_tercih) = COND zsd_de_telsel_tercih(
                            WHEN ls_input-tercih IS NOT INITIAL THEN ls_input-tercih
                            ELSE default_tercih( iv_telefon = ls_input-telefon
                                                 iv_email   = ls_input-email ) ).
        save_tercih( iv_kunnr  = lv_kunnr
                     iv_parnr  = lv_parnr_yeni
                     iv_tercih = lv_tercih ).

        er_entity          = ls_input.
        er_entity-musteri  = lv_kunnr.
        er_entity-parnr    = lv_parnr_yeni.
        er_entity-tercih   = lv_tercih.
      ENDIF.
    ENDIF.
  ENDMETHOD.


*======================================================================*
* ILETISIMSET_DELETE_ENTITY: kişi silinince tercih satırı da silinir
*======================================================================*
  METHOD iletisimset_delete_entity.
    DATA ls_keys TYPE zcl_zfio_telsel_cus_01_mpc=>ts_iletisim.
    DATA lv_kunnr TYPE kunnr.
    DATA lv_parnr TYPE parnr.

    io_tech_request_context->get_converted_keys( IMPORTING es_key_values = ls_keys ).

    super->iletisimset_delete_entity(
      EXPORTING
        iv_entity_name          = iv_entity_name
        iv_entity_set_name      = iv_entity_set_name
        iv_source_name          = iv_source_name
        it_key_tab              = it_key_tab
        io_tech_request_context = io_tech_request_context
        it_navigation_path      = it_navigation_path ).

    lv_kunnr = ls_keys-musteri.
    lv_kunnr = |{ lv_kunnr ALPHA = IN }|.
    lv_parnr = ls_keys-parnr.

    IF lv_parnr IS NOT INITIAL.
      DELETE FROM zsd_t_telsel_trc WHERE kunnr = @lv_kunnr
                                     AND parnr = @lv_parnr.
      COMMIT WORK AND WAIT.
    ENDIF.
  ENDMETHOD.


*======================================================================*
* VISITINGSET_GET_ENTITY: arama saatleri diyaloğu için tercih
*======================================================================*
  METHOD visitingset_get_entity.
    DATA lv_kunnr TYPE kunnr.
    DATA lv_parnr TYPE parnr.

    super->visitingset_get_entity(
      EXPORTING
        iv_entity_name          = iv_entity_name
        iv_entity_set_name      = iv_entity_set_name
        iv_source_name          = iv_source_name
        it_key_tab              = it_key_tab
        io_request_object       = io_request_object
        io_tech_request_context = io_tech_request_context
        it_navigation_path      = it_navigation_path
      IMPORTING
        er_entity               = er_entity
        es_response_context     = es_response_context ).

    CHECK er_entity-query IS NOT INITIAL.
    SPLIT er_entity-query AT '-' INTO lv_kunnr lv_parnr.
    lv_kunnr = |{ lv_kunnr ALPHA = IN }|.
    lv_parnr = |{ lv_parnr ALPHA = IN }|.

    SELECT SINGLE tercih FROM zsd_t_telsel_trc
      INTO @er_entity-tercih
      WHERE kunnr = @lv_kunnr
        AND parnr = @lv_parnr.
    IF sy-subrc <> 0.
      er_entity-tercih = default_tercih( iv_telefon = er_entity-telefon
                                         iv_email   = er_entity-email ).
    ENDIF.
  ENDMETHOD.


*======================================================================*
* VISITINGSET_CREATE_ENTITY: arama saatleri kaydında tercih de yazılır
*======================================================================*
  METHOD visitingset_create_entity.
    DATA ls_input TYPE zcl_zfio_telsel_cus_01_mpc=>ts_visiting.
    DATA lv_kunnr TYPE kunnr.
    DATA lv_parnr TYPE parnr.

    io_data_provider->read_entry_data( IMPORTING es_data = ls_input ).

    IF ls_input-tercih IS NOT INITIAL AND ls_input-kisinot IS INITIAL.
      IF ( ls_input-tercih = 'T' OR ls_input-tercih = 'B' ) AND ls_input-telefon IS INITIAL.
        raise_error( 'İletişim tercihi telefon içeriyor; telefon numarası giriniz.' ).
      ENDIF.
      IF ( ls_input-tercih = 'M' OR ls_input-tercih = 'B' ) AND ls_input-email IS INITIAL.
        raise_error( 'İletişim tercihi mail içeriyor; mail adresi giriniz.' ).
      ENDIF.
    ENDIF.

    super->visitingset_create_entity(
      EXPORTING
        iv_entity_name          = iv_entity_name
        iv_entity_set_name      = iv_entity_set_name
        iv_source_name          = iv_source_name
        it_key_tab              = it_key_tab
        io_tech_request_context = io_tech_request_context
        it_navigation_path      = it_navigation_path
        io_data_provider        = io_data_provider
      IMPORTING
        er_entity               = er_entity ).

*   Not kaydı (KisiNot dolu) aynı servisi kullanıyor; o durumda tercihe dokunma
    IF ls_input-tercih IS NOT INITIAL AND ls_input-kisinot IS INITIAL.
      SPLIT ls_input-query AT '-' INTO lv_kunnr lv_parnr.
      lv_kunnr = |{ lv_kunnr ALPHA = IN }|.
      lv_parnr = |{ lv_parnr ALPHA = IN }|.
      save_tercih( iv_kunnr  = lv_kunnr
                   iv_parnr  = lv_parnr
                   iv_tercih = ls_input-tercih ).
      er_entity-tercih = ls_input-tercih.
    ENDIF.
  ENDMETHOD.


*======================================================================*
* NOTSET_GET_ENTITYSET: kampanya listesi (tür, geçerlilik ve ürünlerle)
*   Fonksiyon modülü yerine doğrudan tablolardan okunuyor.
*======================================================================*
  METHOD notset_get_entityset.
    SELECT kampanya_no, description, kampanya_turu, datab, datbi
      FROM zsd_t_telselcmpn
      INTO TABLE @DATA(lt_cmp)
      WHERE datab LE @sy-datum
        AND datbi GE @sy-datum
      ORDER BY datab DESCENDING, kampanya_no DESCENDING.

    CHECK lt_cmp IS NOT INITIAL.

    SELECT domvalue_l, ddtext FROM dd07t
      INTO TABLE @DATA(lt_tur)
      WHERE domname    = 'ZSD_DO_TELSEL_KMP_TURU'
        AND ddlanguage = @sy-langu
        AND as4local   = 'A'.

    SELECT i~kampanya_no, i~matnr, t~maktx
      FROM zsd_t_telselcmpi AS i
      LEFT OUTER JOIN makt AS t ON t~matnr = i~matnr
                               AND t~spras = @sy-langu
      FOR ALL ENTRIES IN @lt_cmp
      WHERE i~kampanya_no = @lt_cmp-kampanya_no
      INTO TABLE @DATA(lt_urun).
    SORT lt_urun BY kampanya_no matnr.

    LOOP AT lt_cmp INTO DATA(ls_cmp).
      APPEND INITIAL LINE TO et_entityset ASSIGNING FIELD-SYMBOL(<ls_ent>).
      <ls_ent>-kampanyano      = ls_cmp-kampanya_no.
      <ls_ent>-description     = ls_cmp-description.
      <ls_ent>-kampanyaturu    = ls_cmp-kampanya_turu.
      <ls_ent>-kampanyaturutxt = VALUE #( lt_tur[ domvalue_l = ls_cmp-kampanya_turu ]-ddtext OPTIONAL ).
      <ls_ent>-datab           = ls_cmp-datab.
      <ls_ent>-datbi           = ls_cmp-datbi.

      LOOP AT lt_urun INTO DATA(ls_urun) WHERE kampanya_no = ls_cmp-kampanya_no.
        <ls_ent>-urunler = COND #( WHEN <ls_ent>-urunler IS INITIAL THEN ``
                                   ELSE <ls_ent>-urunler && `; ` )
                           && |{ ls_urun-matnr ALPHA = OUT } { ls_urun-maktx }|.
      ENDLOOP.
    ENDLOOP.
  ENDMETHOD.


*======================================================================*
* ILETISIMTERCIHSE_GET_ENTITYSET: ?$filter=idMusteri eq '...'
*   Müşteri düzeyi (Parnr = 0000000000) ve kişi düzeyindeki tüm tercihler
*======================================================================*
  METHOD iletisimtercihse_get_entityset.
    DATA(lv_kunnr) = get_filter_kunnr( io_tech_request_context ).
    IF lv_kunnr IS INITIAL.
      raise_error( 'Müşteri numarası filtresi zorunludur.' ).
    ENDIF.

    LOOP AT read_tercih( lv_kunnr ) INTO DATA(ls_trc).
      APPEND VALUE #( musteri = ls_trc-kunnr
                      parnr   = ls_trc-parnr
                      tercih  = ls_trc-tercih ) TO et_entityset.
    ENDLOOP.
  ENDMETHOD.


*======================================================================*
* ILETISIMTERCIHSE_CREATE_ENTITY: varsa güncelle, yoksa ekle
*   Parnr boş veya 0000000000 ise müşteri düzeyi
*======================================================================*
  METHOD iletisimtercihse_create_entity.
    DATA ls_input TYPE zcl_zfio_telsel_cus_01_mpc=>ts_iletisimtercih.
    DATA lv_kunnr TYPE kunnr.
    DATA lv_parnr TYPE parnr.

    io_data_provider->read_entry_data( IMPORTING es_data = ls_input ).

    lv_kunnr = ls_input-musteri.
    lv_kunnr = |{ lv_kunnr ALPHA = IN }|.
    lv_parnr = COND #( WHEN ls_input-parnr IS INITIAL THEN gc_parnr_musteri
                       ELSE ls_input-parnr ).

    IF lv_kunnr IS INITIAL.
      raise_error( 'Müşteri numarası zorunludur.' ).
    ENDIF.

    save_tercih( iv_kunnr  = lv_kunnr
                 iv_parnr  = lv_parnr
                 iv_tercih = CONV #( ls_input-tercih ) ).

    er_entity         = ls_input.
    er_entity-musteri = lv_kunnr.
    er_entity-parnr   = lv_parnr.
  ENDMETHOD.


*======================================================================*
* MUSTERINOTSET_GET_ENTITYSET: ?$filter=idMusteri eq '...'
*======================================================================*
  METHOD musterinotset_get_entityset.
    DATA(lv_kunnr) = get_filter_kunnr( io_tech_request_context ).
    IF lv_kunnr IS INITIAL.
      raise_error( 'Müşteri numarası filtresi zorunludur.' ).
    ENDIF.

    SELECT * FROM zsd_t_telsel_not
      INTO TABLE @DATA(lt_not)
      WHERE kunnr = @lv_kunnr
      ORDER BY not_turu.

    LOOP AT lt_not INTO DATA(ls_not).
      APPEND VALUE #( musteri   = ls_not-kunnr
                      not_turu  = ls_not-not_turu
                      metin     = ls_not-metin
                      aedat     = ls_not-aedat
                      aezet     = ls_not-aezet
                      aenam     = ls_not-aenam
                      aenam_txt = get_user_name( ls_not-aenam ) ) TO et_entityset.
    ENDLOOP.
  ENDMETHOD.


*======================================================================*
* MUSTERINOTSET_CREATE_ENTITY: varsa güncelle, yoksa ekle; boş metin = sil
*======================================================================*
  METHOD musterinotset_create_entity.
    DATA ls_input TYPE zcl_zfio_telsel_cus_01_mpc=>ts_musterinot.
    DATA ls_not   TYPE zsd_t_telsel_not.

    io_data_provider->read_entry_data( IMPORTING es_data = ls_input ).

    ls_not-kunnr    = ls_input-musteri.
    ls_not-kunnr    = |{ ls_not-kunnr ALPHA = IN }|.
    ls_not-not_turu = ls_input-not_turu.

    IF ls_not-kunnr IS INITIAL OR ls_not-not_turu IS INITIAL.
      raise_error( 'Müşteri numarası ve not türü zorunludur.' ).
    ENDIF.

    IF condense( val = ls_input-metin ) IS INITIAL.
      DELETE FROM zsd_t_telsel_not WHERE kunnr    = @ls_not-kunnr
                                     AND not_turu = @ls_not-not_turu.
      COMMIT WORK AND WAIT.
*     Yanıtta tarih/saat boş kalırsa (Edm.DateTime, Nullable değil) Gateway
*     500 döner; silme zamanı ve kullanıcısı ile dolduruyoruz.
      er_entity = VALUE #( musteri   = ls_not-kunnr
                           not_turu  = ls_not-not_turu
                           aedat     = sy-datum
                           aezet     = sy-uzeit
                           aenam     = sy-uname
                           aenam_txt = get_user_name( sy-uname ) ).
      RETURN.
    ENDIF.

    ls_not-metin = ls_input-metin.
    ls_not-aedat = sy-datum.
    ls_not-aezet = sy-uzeit.
    ls_not-aenam = sy-uname.
    MODIFY zsd_t_telsel_not FROM ls_not.
    IF sy-subrc <> 0.
      raise_error( 'Not kaydedilemedi.' ).
    ENDIF.
    COMMIT WORK AND WAIT.

    er_entity = VALUE #( musteri   = ls_not-kunnr
                         not_turu  = ls_not-not_turu
                         metin     = ls_not-metin
                         aedat     = ls_not-aedat
                         aezet     = ls_not-aezet
                         aenam     = ls_not-aenam
                         aenam_txt = get_user_name( ls_not-aenam ) ).
  ENDMETHOD.


*======================================================================*
* Yardımcı metotlar (private)
*======================================================================*
  METHOD get_filter_kunnr.
    DATA(lt_so) = io_tech_request_context->get_filter( )->get_filter_select_options( ).
    READ TABLE lt_so INTO DATA(ls_so) WITH KEY property = 'MUSTERI'.
    IF sy-subrc = 0.
      READ TABLE ls_so-select_options INTO DATA(ls_range) INDEX 1.
      IF sy-subrc = 0.
        rv_kunnr = ls_range-low.
        rv_kunnr = |{ rv_kunnr ALPHA = IN }|.
      ENDIF.
    ENDIF.
  ENDMETHOD.


  METHOD read_tercih.
    SELECT * FROM zsd_t_telsel_trc
      INTO TABLE @rt_trc
      WHERE kunnr = @iv_kunnr.
  ENDMETHOD.


  METHOD save_tercih.
    DATA ls_trc TYPE zsd_t_telsel_trc.

    IF iv_tercih IS INITIAL OR iv_tercih NA 'TMB'.
      raise_error( 'Geçersiz iletişim tercihi.' ).
    ENDIF.

    SELECT SINGLE * FROM zsd_t_telsel_trc
      INTO @ls_trc
      WHERE kunnr = @iv_kunnr
        AND parnr = @iv_parnr.
    IF sy-subrc = 0.
      CHECK ls_trc-tercih <> iv_tercih.
      ls_trc-aedat = sy-datum.
      ls_trc-aenam = sy-uname.
    ELSE.
      ls_trc-kunnr = iv_kunnr.
      ls_trc-parnr = iv_parnr.
      ls_trc-erdat = sy-datum.
      ls_trc-ernam = sy-uname.
    ENDIF.
    ls_trc-tercih = iv_tercih.

    MODIFY zsd_t_telsel_trc FROM ls_trc.
    IF sy-subrc <> 0.
      raise_error( 'İletişim tercihi kaydedilemedi.' ).
    ENDIF.
    COMMIT WORK AND WAIT.
  ENDMETHOD.


  METHOD default_tercih.
*   Kayıtlı tercih yoksa: telefon varsa Telefon, yoksa Mail
    rv_tercih = COND #( WHEN iv_telefon IS NOT INITIAL THEN 'T'
                        WHEN iv_email   IS NOT INITIAL THEN 'M'
                        ELSE 'T' ).
  ENDMETHOD.


  METHOD get_user_name.
    CHECK iv_uname IS NOT INITIAL.
    SELECT SINGLE name_textc FROM user_addr
      INTO @rv_name
      WHERE bname = @iv_uname.
    IF rv_name IS INITIAL.
      rv_name = iv_uname.
    ENDIF.
  ENDMETHOD.


  METHOD raise_error.
    RAISE EXCEPTION TYPE /iwbep/cx_mgw_busi_exception
      EXPORTING
        textid  = /iwbep/cx_mgw_busi_exception=>business_error
        message = CONV bapi_msg( iv_message ).
  ENDMETHOD.
