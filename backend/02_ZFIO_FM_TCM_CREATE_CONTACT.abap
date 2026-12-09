FUNCTION zfio_fm_tcm_create_contact.
*"----------------------------------------------------------------------
*"*"Local Interface:
*"  IMPORTING
*"     VALUE(IV_KUNNR) TYPE  KUNNR OPTIONAL
*"     VALUE(IV_EMAIL) TYPE  CHAR100 OPTIONAL
*"     VALUE(IV_TELEFON) TYPE  CHAR100 OPTIONAL
*"     VALUE(IV_ADSOYAD) TYPE  CHAR100 OPTIONAL
*"     VALUE(IV_TYPE) TYPE  CHAR1 OPTIONAL
*"     VALUE(IV_PARNR) TYPE  PARNR OPTIONAL
*"     VALUE(IV_FAV) TYPE  CHAR1 OPTIONAL
*"     VALUE(IV_NOT) TYPE  CHAR40 OPTIONAL
*"  TABLES
*"      ET_RETURN TYPE  BAPIRET2_T
*"----------------------------------------------------------------------
*  IV_TYPE:
*    I = kişi ekle
*    U = favori yap (müşterinin diğer favorisi kaldırılır)
*    R = favoriden çıkar                                  "PU-XXXXX
*    D = kişi sil
*----------------------------------------------------------------------

  CHECK iv_kunnr IS NOT INITIAL.
  iv_kunnr = |{ iv_kunnr ALPHA = IN }|.

  DATA: ls_cmds_ei_main   TYPE cmds_ei_main, " Total Customer Data
        ls_cmds_ei_extern TYPE cmds_ei_extern, " Complex External Interface for Customers
        es_error          TYPE cvis_message,
        lv_phone1         TYPE LINE OF cvis_ei_phone_t,
        lv_mail           TYPE LINE OF cvis_ei_smtp_t,
        lv_contact        TYPE LINE OF cmds_ei_contacts_t.

  IF iv_telefon IS NOT INITIAL.
    REPLACE ALL OCCURRENCES OF '(' IN iv_telefon WITH ''.
    REPLACE ALL OCCURRENCES OF ')' IN iv_telefon WITH ''.
  ENDIF.

*/ PU-XXXXX favoriden çıkar
  IF iv_type EQ 'R'.
    UPDATE knvk SET pavip = space WHERE kunnr = iv_kunnr
                                    AND parnr = iv_parnr.
    COMMIT WORK AND WAIT.
    RETURN.
  ENDIF.

  IF iv_type EQ 'U' .

    SELECT SINGLE prsnr FROM knvk
      INTO @DATA(lv_prsnr)
      WHERE kunnr EQ @iv_kunnr
        AND parnr EQ @iv_parnr.
    IF sy-subrc EQ 0.
      SELECT SINGLE @abap_true
        FROM knvk
        INTO @DATA(lv_exists)
        WHERE kunnr EQ @iv_kunnr
          AND pavip EQ '2'.
      IF lv_exists EQ abap_true.
        UPDATE knvk SET pavip = space WHERE kunnr = iv_kunnr
                                        AND pavip = '2'.
        COMMIT WORK AND WAIT.
      ENDIF.


      UPDATE knvk SET pavip = '2'  WHERE kunnr EQ iv_kunnr
                                     AND parnr EQ iv_parnr.
      COMMIT WORK AND WAIT.

    ENDIF.
    EXIT.

  ELSEIF iv_type EQ 'I'."insert

*existing customer is getting updated, hence object_task – ‘U’
    ls_cmds_ei_extern-header-object_instance-kunnr = iv_kunnr.
    ls_cmds_ei_extern-header-object_task           = 'U'."I for insert U for update

    SELECT parnr FROM knvk
      INTO TABLE @DATA(lt_parnr)
      WHERE kunnr = @iv_kunnr.
    IF lines( lt_parnr ) EQ 5.
*      zsd 220
      MESSAGE e220(zsd) INTO DATA(lv_msg).
      APPEND VALUE #(  type = 'E'
                       id   = 'ZSD'
                       number = '220'
                       message = lv_msg
                       message_v1 = lv_msg ) TO et_return.
      RETURN.
    ENDIF.


*fil lastname, title,
    lv_contact-task = 'I'.
    lv_contact-address_type_3-task = 'I'.
    lv_contact-address_type_3-postal-data-title_p = '0002'.
    lv_contact-address_type_3-postal-datax-title_p = 'X'.

    lv_contact-data_key-parnr =  iv_parnr.
    lv_contact-data-parau     = iv_not.
    lv_contact-datax-parau    = 'X'.

    lv_contact-address_type_3-postal-data-lastname = iv_adsoyad.
    lv_contact-address_type_3-postal-datax-lastname = 'X'.

*fill telephone
*/ PU-XXXXX telefon sadece doluysa eklenir (yalnız mail tercihli kişi girilebiliyor)
    IF iv_telefon IS NOT INITIAL.
      lv_phone1-contact-task = 'I'.
      lv_phone1-contact-data-telephone = iv_telefon.
      lv_phone1-contact-datax-telephone = 'X'.
      lv_phone1-contact-data-r_3_user = '1'.
      lv_phone1-contact-datax-r_3_user = 'X'.
      INSERT lv_phone1 INTO TABLE lv_contact-address_type_3-communication-phone-phone.
    ENDIF.

*/ PU-XXXXX sabit ikinci telefon ('9710893900') kaldırıldı

*/ PU-XXXXX mail sadece doluysa eklenir
    IF iv_email IS NOT INITIAL.
      lv_mail-contact-task = 'I'.
      lv_mail-contact-data-e_mail = iv_email.
      lv_mail-contact-datax-e_mail = 'X'.
      lv_mail-contact-data-r_3_user = '2'.
      lv_mail-contact-datax-r_3_user = 'X'.
      INSERT lv_mail INTO TABLE lv_contact-address_type_3-communication-smtp-smtp.
    ENDIF.

    INSERT lv_contact INTO TABLE ls_cmds_ei_extern-central_data-contact-contacts.

    APPEND ls_cmds_ei_extern TO ls_cmds_ei_main-customers.

    IF ls_cmds_ei_main IS NOT INITIAL.

      CALL METHOD cmd_ei_api=>initialize.
      CALL METHOD cmd_ei_api=>lock( iv_kunnr = ls_cmds_ei_extern-header-object_instance-kunnr ).
      CALL METHOD cmd_ei_api=>maintain
        EXPORTING
          is_master_data = ls_cmds_ei_main " Total Customer Data
        IMPORTING
          es_error       = es_error. " Error Indicator and System Messages
      CALL METHOD cmd_ei_api=>unlock( iv_kunnr = ls_cmds_ei_extern-header-object_instance-kunnr ).

      IF es_error-is_error EQ abap_true.
        et_return[] = es_error-messages[].
        CALL FUNCTION 'BAPI_TRANSACTION_ROLLBACK'.
        RETURN.
      ENDIF.
    ENDIF.

    CALL FUNCTION 'BAPI_TRANSACTION_COMMIT'
      EXPORTING
        wait = 'X'.

  ELSEIF  iv_type = 'D'. "deletion


    lv_contact-task = 'D'.
    lv_contact-data_key-parnr =  iv_parnr.

    INSERT lv_contact INTO TABLE ls_cmds_ei_extern-central_data-contact-contacts.

    APPEND ls_cmds_ei_extern TO ls_cmds_ei_main-customers.

    IF ls_cmds_ei_main IS NOT INITIAL.

      CALL METHOD cmd_ei_api=>initialize.
      CALL METHOD cmd_ei_api=>lock( iv_kunnr = ls_cmds_ei_extern-header-object_instance-kunnr ).
      CALL METHOD cmd_ei_api=>maintain
        EXPORTING
          is_master_data = ls_cmds_ei_main " Total Customer Data
        IMPORTING
          es_error       = es_error. " Error Indicator and System Messages
      CALL METHOD cmd_ei_api=>unlock( iv_kunnr = ls_cmds_ei_extern-header-object_instance-kunnr ).
      IF es_error-is_error EQ abap_true.
        et_return[] = es_error-messages[].
        CALL FUNCTION 'BAPI_TRANSACTION_ROLLBACK'.
        RETURN.
      ENDIF.
    ENDIF.


    CALL FUNCTION 'BAPI_TRANSACTION_COMMIT'
      EXPORTING
        wait = 'X'.
  ENDIF.
ENDFUNCTION.
