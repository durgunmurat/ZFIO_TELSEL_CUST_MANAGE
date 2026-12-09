sap.ui.define(
  [
    "zfiotelselkokpit/controller/BaseController",
    "sap/ui/model/json/JSONModel",
    "zfiotelselkokpit/model/formatter",
    "sap/ui/model/Filter",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/ui/model/FilterOperator",
    "sap/ui/core/routing/History",
    "sap/m/Dialog",
    "sap/m/Button",
    "sap/m/Text",
    "sap/m/Toolbar",
  ],
  function (t, a, i, o, r, l, s, n, d, u, p, g) {
    "use strict";
    var oController;

    return t.extend("zfiotelselkokpit.controller.Detail", {
      formatter: i,

      _getInitialAgentIdFromUrl: function () {
        var sHref = window.location.href || "";
        var aQueryParts = [];

        if (window.location.search) {
          aQueryParts.push(window.location.search.substring(1));
        }

        var iHrefQueryIndex = sHref.indexOf("?");
        if (iHrefQueryIndex > -1) {
          aQueryParts.push(sHref.substring(iHrefQueryIndex + 1).split("#")[0]);
        }

        var sHash = window.location.hash || "";
        var iHashQueryIndex = sHash.indexOf("?");
        if (iHashQueryIndex > -1) {
          aQueryParts.push(sHash.substring(iHashQueryIndex + 1));
        }

        for (var i = 0; i < aQueryParts.length; i++) {
          var oParams = new URLSearchParams(aQueryParts[i]);
          var sAgentId = oParams.get("agentId");
          if (sAgentId) {
            return decodeURIComponent(sAgentId);
          }
        }

        return "";
      },

      onInit: function () {
        var e = this;
        this.oBundle = this.getOwnerComponent()
          .getModel("i18n")
          .getResourceBundle();
        this.date = new Date();
        this.date.setDate(this.date.getDate());

        var oTable = this.byId("lineItemsList");
        oTable.addEventDelegate({
          onpaste: this.onClipboardPaste.bind(this),
        });
        this._initUrunListesiEtkilesim();

        this.onSetSelectionModel();
        this.onSetDetailModel();

        // Yeni tasarım: müşteri notları ve not türleri
        this.getView().setModel(
          new sap.ui.model.json.JSONModel({ Turu: "00", Taslak: "", Map: {} }),
          "MusteriNot",
        );
        this.getView().setModel(
          new sap.ui.model.json.JSONModel({
            results: [{ key: "00", text: "Müşteri Genel" }],
          }),
          "NotTuruList",
        );

        var complete_url = window.location.href;

        var sAgentId = this._getInitialAgentIdFromUrl();
        if (sAgentId) {
          this._sInitialAgentId = sAgentId;
          var oSelection = this.getModel("selectionModel");
          oSelection.setProperty("/InitialAgentId", sAgentId);

          // 1. Önce ID'yi atayalım (kullanıcı beklerken ekranda ID görünsün)
          oSelection.setProperty("/SicilId", sAgentId);
          if (this.byId("_idTemsilci")) {
            this.byId("_idTemsilci").setValue(sAgentId);
          }
          // 2. onInit içinde olduğumuz için modeli OwnerComponent üzerinden alıyoruz
          // Bu sayede OData'ya isteğin kesinlikle gitmesini garantiliyoruz
          var oDataModel = this.getOwnerComponent().getModel();

          if (oDataModel) {
            oDataModel.read("/SicilSet", {
              filters: [
                // onValueHelpSearchSicil'deki gibi "Search" parametresine agentId gönderiyoruz
                new sap.ui.model.Filter(
                  "Search",
                  sap.ui.model.FilterOperator.Contains,
                  sAgentId,
                ),
              ],
              success: function (oData) {
                if (oData && oData.results && oData.results.length > 0) {
                  // Backend'den gelen ilk eşleşen sicili al
                  var oSicilData = oData.results[0];
                  var sicil = oSicilData.idTemsilci || sAgentId;
                  var newSicil = sicil.replace(/^0+/, "");

                  // Tam olarak onValueHelpCloseSicil içindeki ekran değiştirme mantığı
                  oSelection.setProperty("/SicilVisible", false);
                  oSelection.setProperty("/MusteriVisible", true);
                  oSelection.setProperty("/SicilId", newSicil);
                  oSelection.setProperty("/SicilAd", oSicilData.TemsilciAdi);
                  oSelection.setProperty("/SicilName2", oSicilData.Name2 || "");
                  oSelection.setProperty("/Kunnr", "");
                  oSelection.setProperty("/Name", "");

                  try {
                    var button = sap.ui
                      .getCore()
                      .byId(this.createId("idRBMus"));
                    sap.ui
                      .getCore()
                      .byId(this.createId("rbGMain"))
                      .setSelectedButton(button);
                  } catch (e) {}
                }
              }.bind(this),
              error: function () {
                // Hata durumunda model bozulmaz, sadece ID kalır
                sap.m.MessageToast.show("Temsilci bilgisi alınamadı.");
              },
            });
          }
        }

        // var complete_url = "https://sapfioridev.sutas.com.tr:8443/sap/bc/ui2/flp#ztelselkokpit-display?108472";
        var idMusteri = "";
        var idMusteriTmp = "";
        var pieces = complete_url.split("?");
        for (var i = 0; i < pieces.length; i++) {
          idMusteriTmp = complete_url.split("?")[i];
          if (isNaN(idMusteriTmp)) {
          } else {
            idMusteri = idMusteriTmp;
            break;
          }
        }
        this.byId("idInputMusteri").setValue(idMusteri);
        this.byId("_idMusteri").setValue(idMusteri);
        if (idMusteri !== "") {
          this.getMusteri();
        }

        // Store event delegate reference for cleanup in onExit
        this._eventDelegate = {
          onAfterRendering: function () {
            if (!this._urunGrupLoaded) {
              this._loadUrunGrupData();
              this._urunGrupLoaded = true;
            }
          }.bind(this),
        };
        this.getView().addEventDelegate(this._eventDelegate, this);
      },

      /**
       * Lazy load UrunGrp data after initial rendering
       * @private
       */
      _loadUrunGrupData: function () {
        var that = this;
        var SAPoData =
          this.getView().getModel() ||
          new sap.ui.model.odata.v2.ODataModel(
            "/sap/opu/odata/sap/ZFIO_TELSEL_CUST_MANAGE_SRV_01/",
            {
              useBatch: false,
              defaultCountMode: "None",
            },
          );

        var jsonData = new sap.ui.model.json.JSONModel();
        jsonData.setSizeLimit(10000000);
        SAPoData.read("/UrunGrupSet", {
          urlParameters: {
            $select: "UrunGrp,UrunGrpTxt",
          },
          success: function (oData, oResponse) {
            if (oData.results && oData.results.length > 0) {
              jsonData.setData(oData);
              that.getView().setModel(jsonData, "UrunGrpList");
              // Yeni tasarım: not türleri = Müşteri Genel ('00') + ürün kategorileri
              that
                .getView()
                .getModel("NotTuruList")
                .setProperty(
                  "/results",
                  [{ key: "00", text: "Müşteri Genel" }].concat(
                    oData.results
                      .filter(function (g) {
                        return g.UrunGrp && g.UrunGrp !== "00";
                      })
                      .map(function (g) {
                        return { key: g.UrunGrp, text: g.UrunGrpTxt };
                      }),
                  ),
                );
            } else {
              jsonData.setData([]);
              that.getView().setModel(jsonData, "UrunGrpList");
            }
          },
          error: function (oError) {
            try {
              var errMessage = JSON.parse(oError.responseText);
              errMessage = errMessage.error.message.value;
            } catch (e) {
              errMessage = oError.message;
            }
            sap.m.MessageBox.alert(errMessage, {
              icon: sap.m.MessageBox.Icon.ERROR,
              title: that
                .getView()
                .getModel("i18n")
                .getResourceBundle()
                .getText("hataUyari"),
            });
          },
        });
      },
      _onRouteMatched: function (oEvent) {
        oController = this;
      },

      onBeforeRendering: function () {
        // Moved heavy OData loading to lazy _loadUrunGrupData() for better startup performance
        // This method is now intentionally lightweight
      },

      onAfterRendering: function () {
        oController = this;
      },

      /**
       * Clean up resources when controller is destroyed
       * Prevents memory leaks by destroying all dialog instances and detaching event handlers
       * @public
       */
      onExit: function () {
        // Destroy all dialog instances to prevent memory leaks
        var dialogInstances = [
          "_oMusteriValueHelpDialog",
          "_oMatnrValueHelpDialog",
          "_valueHelpDialogSum",
          "_valueHelpDialogKisiNot",
          "_valueHelpDialogVisiting",
          "_valueHelpDialogPayment",
          "_valueHelpDialogKisi",
          "_valueHelpDialogKunnr",
          "_busyDialog",
          "_busyDialogSim",
          "_busyDialogSave",
          "_busyDialogDelete",
          "_busyDialogList",
        ];

        dialogInstances.forEach(
          function (dialogName) {
            if (this[dialogName]) {
              this[dialogName].destroy();
              this[dialogName] = null;
            }
          }.bind(this),
        );

        // Clean up any event delegates
        if (this.getView()) {
          this.getView().removeEventDelegate(this._eventDelegate);
        }

        // Ürün listesi hover/odak dinleyicileri ve hover kutusu
        jQuery(document).off(".telselUrun");
        clearTimeout(this._iHoverTimer);
        if (this._oHoverDom) {
          this._oHoverDom.remove();
          this._oHoverDom = null;
        }

        // Destroy models that were created in this controller
        var localModels = [
          "SiparisList",
          "OzetList",
          "OzetPopupList",
          "OdemeList",
          "UrunGrpList",
        ];
        localModels.forEach(
          function (modelName) {
            var model = this.getView() && this.getView().getModel(modelName);
            if (model && model.destroy) {
              model.destroy();
            }
          }.bind(this),
        );
      },

      getMusteri: function () {
        var cari =
          (this.getView().byId("_idMusteri") &&
            this.getView().byId("_idMusteri").getValue()) ||
          "";
        if (!cari) return;
        var that = this;
        var oSelection = this.getModel("selectionModel");
        var oDataModel =
          this.getView().getModel() ||
          this._serviceModel ||
          new sap.ui.model.odata.v2.ODataModel(
            "/sap/opu/odata/sap/ZFIO_TELSEL_CUST_MANAGE_SRV_01/",
            true,
          );

        sap.ui.core.BusyIndicator.show(0);

        // promisified read for clarity
        var read = function (sPath) {
          return new Promise(function (resolve, reject) {
            oDataModel.read(sPath, {
              success: resolve,
              error: reject,
            });
          });
        };

        read("/MusteriSet('" + cari + "')")
          .then(function (oData) {
            var newKunnr = (cari || "").replace(/^0+/, "");
            if (oData && oData.Name) {
              oSelection.setProperty("/AgEnabled", true);
              oSelection.setProperty("/Kunnr", newKunnr);
              oSelection.setProperty("/Name", oData.Name);
              oSelection.setProperty("/SicilId", oData.idTemsilci || "");
              oSelection.setProperty("/SicilAd", oData.TemsilciAdi || "");
              oSelection.setProperty(
                "/SevkiyatVisible",
                !!oData.SevkiyatVisible,
              );
              if (oData.SevkiyatDay === "X") {
                oSelection.setProperty("/OPVisible", true);
                oSelection.setProperty("/OPMusSip", "Müşteri Sip.");
                oSelection.setProperty("/Panel6", true);
              }
              // PU-20338
              if (oData.SevkiyatVisible === true) {
                oSelection.setProperty("/OPSevkText", "Dist.Sevk.Günleri");
              } else {
                oSelection.setProperty("/OPSevkText", "Kanal");
              }
              try {
                var button = sap.ui.getCore().byId(that.createId("idRBMus"));
                sap.ui
                  .getCore()
                  .byId(that.createId("rbGMain"))
                  .setSelectedButton(button);
              } catch (e) {}
              oSelection.setProperty("/SicilVisible", false);
              oSelection.setProperty("/MusteriVisible", true);
              // yükle
              that.byId("_idBtnListNew") &&
                that.byId("_idBtnListNew").firePress();
            } else if (oData && oData.TemsilciAdi) {
              oSelection.setProperty("/SicilId", oData.idTemsilci || "");
              oSelection.setProperty("/SicilAd", oData.TemsilciAdi || "");
              if (oData.SevkiyatDay === "X") {
                oSelection.setProperty("/OPVisible", true);
                oSelection.setProperty("/OPMusSip", "Müşteri Sip.");
                oSelection.setProperty("/Panel6", true);
              }
              oSelection.setProperty(
                "/SevkiyatVisible",
                !!oData.SevkiyatVisible,
              );
              // PU-20338
              if (oData.SevkiyatVisible === true) {
                oSelection.setProperty("/OPSevkText", "Dist.Sevk.Günleri");
              } else {
                oSelection.setProperty("/OPSevkText", "Kanal");
              }
              try {
                var btn = sap.ui.getCore().byId(that.createId("idRBMus"));
                sap.ui
                  .getCore()
                  .byId(that.createId("rbGMain"))
                  .setSelectedButton(btn);
              } catch (e) {}
              oSelection.setProperty("/SicilVisible", false);
              oSelection.setProperty("/MusteriVisible", true);
            }
          })
          .catch(function () {
            // ignore detailed failure here
          })
          .finally(function () {
            sap.ui.core.BusyIndicator.hide(0);
          });
      },

      onPressMalzemeListesiNew: function (e) {
        // var l = this.getModel("selectionModel");

        // var jsonRefresh = new sap.ui.model.json.JSONModel();
        // jsonRefresh.setData([]);
        // this.getView().setModel(jsonRefresh, "OzetList");
        // this.getView().setModel(jsonRefresh, "OzetPopupList");

        // this.byId("_id22").setValue("0");
        // this.byId("_id24").setValue("0");
        // this.byId("_id26").setValue("0");
        // this.byId("_IDGenFeedInput1").setValue("");

        // this.byId("_IDGenComboBox3").setSelectedKey("");
        // // this.byId("multiComboBox1").clearSelection("");
        // // this.byId("multiComboBox2").clearSelection("");
        // // this.byId("multiComboBox3").clearSelection("");
        // // this.byId("multiComboBox4").clearSelection("");

        // l.setProperty("/Enabled", false);
        // l.setProperty("/TelPaym", "");
        // l.setProperty("/MailPaym", "");

        // var cari = this.getView().byId("_idMusteri").getValue();
        // var that = this;
        // var SAPoData = new sap.ui.model.odata.v2.ODataModel(
        //   "/sap/opu/odata/sap/ZFIO_TELSEL_CUST_MANAGE_SRV_01/",
        //   true
        // );

        // sap.ui.core.BusyIndicator.show(0);
        // var jsonData = new sap.ui.model.json.JSONModel();
        // //jsonData.setDefaultBindingMode(sap.ui.model.BindingMode.OneWay);
        // jsonData.setSizeLimit("10000000");
        // SAPoData.read("/SiparisSet", {
        //   filters: [
        //     new sap.ui.model.Filter(
        //       "idMusteri",
        //       sap.ui.model.FilterOperator.EQ,
        //       cari
        //     ),
        //   ],
        //   success: function (oData, oResponse) {
        //     sap.ui.core.BusyIndicator.hide(0);
        //     if (oData.results && oData.results.length > 0) {
        //       jsonData.setData(oData);
        //       that.getView().setModel(jsonData, "SiparisList");

        //       l.setProperty("/FirstDay", oData.results[0].FirstDay);
        //       l.setProperty("/SecondDay", oData.results[0].SecondDay);
        //       l.setProperty("/ThirdDay", oData.results[0].ThirdDay);
        //     } else {
        //       jsonData.setData([]);
        //       that.getView().setModel(jsonData, "SiparisList");
        //     }
        //   },
        //   error: function (oError) {
        //     try {
        //       var errMessage = JSON.parse(oError.responseText);
        //       errMessage = errMessage.error.message.value;
        //     } catch (e) {
        //       errMessage = oError.message;
        //     }
        //     sap.m.MessageBox.alert(errMessage, {
        //       icon: sap.m.MessageBox.Icon.ERROR,
        //       title: this.getView()
        //         .getModel("i18n")
        //         .getResourceBundle()
        //         .getText("hataUyari"),
        //     });
        //     sap.ui.core.BusyIndicator.hide(0);
        //   },
        // });

        // var jsonDataPaym = new sap.ui.model.json.JSONModel();
        // jsonDataPaym.setSizeLimit("10000000");
        // SAPoData.read("/OdemeSet", {
        //   filters: [
        //     new sap.ui.model.Filter(
        //       "idMusteri",
        //       sap.ui.model.FilterOperator.EQ,
        //       cari
        //     ),
        //   ],
        //   success: function (oDataPaym, oResponsePaym) {
        //     sap.ui.core.BusyIndicator.hide(0);
        //     if (oDataPaym.results && oDataPaym.results.length > 0) {
        //       jsonDataPaym.setData(oDataPaym);
        //       that.getView().setModel(jsonDataPaym, "OdemeList");
        //       l.setProperty("/TelPaym", oDataPaym.results[0].Telefon);
        //       l.setProperty("/MailPaym", oDataPaym.results[0].Email);
        //     } else {
        //       jsonDataPaym.setData([]);
        //       that.getView().setModel(jsonDataPaym, "OdemeList");
        //     }
        //   },
        //   error: function (oErrorPaym) {
        //     sap.ui.core.BusyIndicator.hide(0);
        //   },
        // });

        // var that = this;
        // var a = true;
        // if (this.selectionModel.oData.Kunnr == "") {
        //   var i = "Müşteri giriniz";
        //   sap.m.MessageToast.show(i);
        //   sap.ui.core.BusyIndicator.hide(0);
        // } else {
        //   var o = this;
        //   var acikSip = that.byId("_IDGenComboBox3").getBinding("items");
        //   var r = that.byId("_idCBoxPerson").getBinding("items");
        //   var p = that.byId("_IDGenList2").getBinding("items");
        //   var s = that.byId("_IDGenList3").getBinding("items");
        //   if (this.selectionModel.oData.SevkiyatVisible == true) {
        //     var sOP = that.byId("_IDGenList6").getBinding("items");
        //   }
        //   // if (this.selectionModel.oData.OPVisible == true) {
        //   var reportHeader = that
        //     .byId("idReportHeaderTable")
        //     .getBinding("items");
        //   // }
        //   var n = [];
        //   var nReport = [];

        //   var cari = o.getView().byId("_idMusteri").getValue();
        //   n.push(
        //     new sap.ui.model.Filter(
        //       "idMusteri",
        //       sap.ui.model.FilterOperator.EQ,
        //       cari
        //     )
        //   );
        //   nReport.push(
        //     new sap.ui.model.Filter(
        //       "Kunnr",
        //       sap.ui.model.FilterOperator.EQ,
        //       cari
        //     )
        //   );

        //   // var initial = "initial";
        //   // nReport.push(
        //   //   new sap.ui.model.Filter(
        //   //     "Erdat",
        //   //     sap.ui.model.FilterOperator.EQ,
        //   //     initial
        //   //   )
        //   // );

        //   var oModel = new sap.ui.model.odata.v2.ODataModel(
        //     "/sap/opu/odata/sap/ZFIO_TELSEL_CUST_MANAGE_SRV_01/",
        //     true
        //   );

        //   acikSip.filter(new sap.ui.model.Filter(n, true));
        //   r.filter(new sap.ui.model.Filter(n, true));
        //   p.filter(new sap.ui.model.Filter(n, true));
        //   s.filter(new sap.ui.model.Filter(n, true));
        //   if (this.selectionModel.oData.SevkiyatVisible == true) {
        //     sOP.filter(new sap.ui.model.Filter(n, true));
        //   }
        //   // if (this.selectionModel.oData.OPVisible == true) {
        //   reportHeader.filter(new sap.ui.model.Filter(nReport, true));
        //   // }

        //   var numberOfDays = 1;
        //   var numberOfDaysToAdd = 1;
        //   var today = new Date();
        //   var day = today.getDay();

        //   oModel.read("/CariSet('" + cari + "')", {
        //     success: function (oData, oResponse) {
        //       l.setProperty("/ToplamBakiye", oData.ToplamBakiye);
        //       l.setProperty("/ToplamBak", oData.ToplamBakiye);
        //       l.setProperty("/VadeBorc", oData.VadeBorc);
        //       l.setProperty("/Email", oData.Email);
        //       l.setProperty("/Telefon", oData.Telefon);
        //       // l.setProperty("/KisiNot",oData.KisiNot);
        //       l.setProperty("/Kanal", oData.Kanal);
        //       l.setProperty("/VadeGun", oData.VadeGun);
        //       l.setProperty("/KanalMudur", oData.KanalMudur);
        //       l.setProperty("/OperasyonMudur", oData.OperasyonMudur);
        //       l.setProperty("/OrganizasyonMudur", oData.OrganizasyonMudur);
        //       l.setProperty("/BolgeMudur", oData.BolgeMudur);
        //       l.setProperty("/Operasyon", oData.Operasyon);
        //       l.setProperty("/Organizasyon", oData.Organizasyon);
        //       l.setProperty("/Plasiyer", oData.Plasiyer);
        //       l.setProperty("/Ed", oData.Ed);
        //       if (oData.Ed == "") {
        //         l.setProperty("/EdVisible", false);
        //       }
        //       if (that.selectionModel.oData.OPVisible == true) {
        //         numberOfDays = parseFloat(oData.NumberOfDays);

        //         if (day != "7") {
        //           if (day > "4") {
        //             numberOfDaysToAdd = numberOfDays + 1;
        //           } else {
        //             numberOfDaysToAdd = numberOfDays;
        //           }
        //         }

        //         var dateFormat2 = sap.ui.core.format.DateFormat.getDateInstance(
        //           {
        //             pattern: "dd-MM-yyyy",
        //           }
        //         );
        //         today.setDate(today.getDate() + numberOfDaysToAdd);
        //         var dateFormatted2 = dateFormat2.format(today);

        //         that.getView().byId("idDate1").setValue(dateFormatted2);
        //         l.setProperty("/Vdatu", dateFormatted2);
        //       }
        //     },
        //     error: function (err) {
        //       alert("Error!");
        //     },
        //   });
        //   sap.ui.core.BusyIndicator.show(0);

        //   acikSip.refresh();
        //   r.refresh();
        //   p.refresh();
        //   s.refresh();
        //   // if (this.selectionModel.oData.OPVisible == true) {
        //   if (this.selectionModel.oData.SevkiyatVisible == true) {
        //     sOP.refresh();
        //     // reportHeader.refresh();
        //   }

        //   l.setProperty("/UrunPanelExpanded", true);
        //   l.setProperty("/Panel2", true);
        //   l.setProperty("/Panel3", true);
        //   l.setProperty("/Panel4", true);
        //   l.setProperty("/UrunPanelVisible", true);
        //   l.setProperty("/SelectionScreenPanelExpanded", true);
        //   if (this.selectionModel.oData.OPVisible == true) {
        //     l.setProperty("/OPVisible", true);
        //     l.setProperty("/Panel6", true);
        //   }
        //   if (this.selectionModel.oData.SevkiyatVisible == true) {
        //     l.setProperty("/OPSevkText", "Dist.Sevk.Günleri");
        //   }
        //   l.setProperty("/DisplayMode", true);
        //   sap.ui.core.BusyIndicator.hide(0);

        //   if (this.selectionModel.oData.OPVisible == false) {
        //     if (day == "6") {
        //       numberOfDaysToAdd = 2;
        //     }

        //     var dateFormat = sap.ui.core.format.DateFormat.getDateInstance({
        //       pattern: "dd-MM-yyyy",
        //     });
        //     today.setDate(today.getDate() + numberOfDaysToAdd);
        //     var dateFormatted = dateFormat.format(today);

        //     this.getView().byId("idDate1").setValue(dateFormatted);
        //     l.setProperty("/Vdatu", dateFormatted);
        //   }
        //   // else {
        //   //   if (day != "7") {
        //   //     if(day >= "4"){
        //   //       numberOfDaysToAdd = numberOfDays + 1 ;
        //   //     }
        //   //     else{
        //   //     numberOfDaysToAdd = numberOfDays;
        //   //     }
        //   //   }
        //   // }
        // }

        // var dialog = new sap.m.BusyDialog({
        //   text: "Müşteri Yükleniyor...",
        // });

        // dialog.open();

        // var that = this;
        // var oSelection = this.getModel("selectionModel");

        // // Clear summary models / inputs
        // var jsonRefresh = new sap.ui.model.json.JSONModel([]);
        // this.getView().setModel(jsonRefresh, "OzetList");
        // this.getView().setModel(jsonRefresh, "OzetPopupList");

        // ["_id22", "_id24", "_id26", "_IDGenFeedInput1"].forEach(function (id) {
        //   that.byId(id) &&
        //     that.byId(id).setValue(id === "_IDGenFeedInput1" ? "" : "0");
        // });
        // that.byId("_IDGenComboBox3") &&
        //   that.byId("_IDGenComboBox3").setSelectedKey("");
        // oSelection.setProperty("/OrderDelete", false);
        // oSelection.setProperty("/Enabled", false);
        // oSelection.setProperty("/TelPaym", "");
        // oSelection.setProperty("/MailPaym", "");

        // var cari =
        //   (this.getView().byId("_idMusteri") &&
        //     this.getView().byId("_idMusteri").getValue()) ||
        //   "";
        // if (!cari) {
        //   sap.m.MessageToast.show("Müşteri giriniz");
        //   return;
        // }

        // var oDataModel =
        //   this.getView().getModel() ||
        //   this._serviceModel ||
        //   new sap.ui.model.odata.v2.ODataModel(
        //     "/sap/opu/odata/sap/ZFIO_TELSEL_CUST_MANAGE_SRV_01/",
        //     true
        //   );

        // sap.ui.core.BusyIndicator.show(0);

        // var readPromise = function (path, filters) {
        //   return new Promise(function (resolve, reject) {
        //     oDataModel.read(path, {
        //       filters: filters || [],
        //       success: resolve,
        //       error: reject,
        //     });
        //   });
        // };

        // var filtersByCustomer = [
        //   new sap.ui.model.Filter(
        //     "idMusteri",
        //     sap.ui.model.FilterOperator.EQ,
        //     cari
        //   ),
        // ];

        // Promise.all([
        //   readPromise("/SiparisSet", filtersByCustomer),
        //   readPromise("/OdemeSet", filtersByCustomer),
        //   readPromise("/CariSet('" + cari + "')"),
        // ])
        //   .then(function (results) {
        //     var siparisData =
        //       results[0] && results[0].results ? results[0] : { results: [] };
        //     var odemeData =
        //       results[1] && results[1].results ? results[1] : { results: [] };
        //     var cariData = results[2] || {};

        //     // SiparisList
        //     var jsonSiparis = new sap.ui.model.json.JSONModel();
        //     jsonSiparis.setData(siparisData);
        //     that.getView().setModel(jsonSiparis, "SiparisList");

        //     if (siparisData.results && siparisData.results.length > 0) {
        //       oSelection.setProperty(
        //         "/FirstDay",
        //         siparisData.results[0].FirstDay
        //       );
        //       oSelection.setProperty(
        //         "/SecondDay",
        //         siparisData.results[0].SecondDay
        //       );
        //       oSelection.setProperty(
        //         "/ThirdDay",
        //         siparisData.results[0].ThirdDay
        //       );
        //     }

        //     // OdemeList
        //     var jsonOdeme = new sap.ui.model.json.JSONModel();
        //     jsonOdeme.setData(odemeData);
        //     that.getView().setModel(jsonOdeme, "OdemeList");
        //     if (odemeData.results && odemeData.results.length > 0) {
        //       oSelection.setProperty(
        //         "/TelPaym",
        //         odemeData.results[0].Telefon || ""
        //       );
        //       oSelection.setProperty(
        //         "/MailPaym",
        //         odemeData.results[0].Email || ""
        //       );
        //     }

        //     // cari related
        //     if (cariData) {
        //       var set = function (k, v) {
        //         oSelection.setProperty(k, v || "");
        //       };
        //       set("/ToplamBakiye", cariData.ToplamBakiye);
        //       set("/ToplamBak", cariData.ToplamBakiye);
        //       set("/VadeBorc", cariData.VadeBorc || 0.0);
        //       set("/Email", cariData.Email);
        //       set("/Telefon", cariData.Telefon);
        //       set("/Kanal", cariData.Kanal);
        //       set("/VadeGun", cariData.VadeGun || 0);
        //       set("/KanalMudur", cariData.KanalMudur);
        //       set("/OperasyonMudur", cariData.OperasyonMudur);
        //       set("/OrganizasyonMudur", cariData.OrganizasyonMudur);
        //       set("/BolgeMudur", cariData.BolgeMudur);
        //       set("/Plasiyer", cariData.Plasiyer);
        //       set("/Ed", cariData.Ed);
        //       if (!cariData.Ed) {
        //         oSelection.setProperty("/EdVisible", false);
        //       }
        //     }

        //     // refresh bindings filtered by customer
        //     try {
        //       var binds = [
        //         that.byId("_IDGenComboBox3") &&
        //           that.byId("_IDGenComboBox3").getBinding("items"),
        //         that.byId("_idCBoxPerson") &&
        //           that.byId("_idCBoxPerson").getBinding("items"),
        //         that.byId("_IDGenList2") &&
        //           that.byId("_IDGenList2").getBinding("items"),
        //         that.byId("_IDGenList3") &&
        //           that.byId("_IDGenList3").getBinding("items"),
        //       ].filter(Boolean);

        //       var filterObj = [
        //         new sap.ui.model.Filter(
        //           "idMusteri",
        //           sap.ui.model.FilterOperator.EQ,
        //           cari
        //         ),
        //       ];
        //       binds.forEach(function (b) {
        //         b.filter(new sap.ui.model.Filter(filterObj, true));
        //         b.refresh && b.refresh();
        //       });

        //       if (
        //         oSelection.oData &&
        //         oSelection.oData.SevkiyatVisible === true
        //       ) {
        //         var sOP =
        //           that.byId("_IDGenList6") &&
        //           that.byId("_IDGenList6").getBinding("items");
        //         sOP && sOP.filter(new sap.ui.model.Filter(filterObj, true));
        //       }

        //       var reportHeader =
        //         that.byId("idReportHeaderTable") &&
        //         that.byId("idReportHeaderTable").getBinding("items");
        //       reportHeader &&
        //         reportHeader.filter(
        //           new sap.ui.model.Filter(
        //             [
        //               new sap.ui.model.Filter(
        //                 "Kunnr",
        //                 sap.ui.model.FilterOperator.EQ,
        //                 cari
        //               ),
        //             ],
        //             true
        //           )
        //         );
        //     } catch (ex) { dialog.close(); }

        //     // UI state
        //     oSelection.setProperty("/UrunPanelExpanded", true);
        //     oSelection.setProperty("/Panel2", true);
        //     oSelection.setProperty("/Panel3", true);
        //     oSelection.setProperty("/Panel4", true);
        //     oSelection.setProperty("/UrunPanelVisible", true);
        //     oSelection.setProperty("/SelectionScreenPanelExpanded", true);
        //     if (oSelection.oData && oSelection.oData.OPVisible === true) {
        //       oSelection.setProperty("/OPVisible", true);
        //       oSelection.setProperty("/Panel6", true);
        //     }
        //     if (oSelection.oData && oSelection.oData.SevkiyatVisible === true) {
        //       oSelection.setProperty("/OPSevkText", "Dist.Sevk.Günleri");
        //     }

        //     // default delivery date (calculation kept but safer)
        //     try {
        //       var today = new Date();
        //       var day = today.getDay();
        //       var numberOfDaysToAdd = 1;
        //       if (oSelection.oData && oSelection.oData.OPVisible === true) {
        //         var numberOfDays = parseFloat(
        //           (cariData && cariData.NumberOfDays) || 1
        //         );
        //         if (day !== 7) {
        //           numberOfDaysToAdd = day > 4 ? numberOfDays + 1 : numberOfDays;
        //         }
        //       } else {
        //         if (day === 6) numberOfDaysToAdd = 2;
        //       }
        //       var dateFormat = sap.ui.core.format.DateFormat.getDateInstance({
        //         pattern: "dd-MM-yyyy",
        //       });
        //       today.setDate(today.getDate() + numberOfDaysToAdd);
        //       var dateFormatted = dateFormat.format(today);
        //       that.getView().byId("idDate1") &&
        //         that.getView().byId("idDate1").setValue(dateFormatted);
        //       oSelection.setProperty("/Vdatu", dateFormatted);
        //     } catch (ex) { dialog.close();}
        //   })
        //   .catch(function (err) {
        //     dialog.close();
        //     try {
        //       var errObj = JSON.parse(err.responseText);
        //       var msg =
        //         errObj.error &&
        //         errObj.error.message &&
        //         errObj.error.message.value
        //           ? errObj.error.message.value
        //           : "Hata";
        //       sap.m.MessageBox.alert(msg, {
        //         icon: sap.m.MessageBox.Icon.ERROR,
        //         title: that
        //           .getView()
        //           .getModel("i18n")
        //           .getResourceBundle()
        //           .getText("hataUyari"),
        //       });
        //     } catch (e) {}
        //   })
        //   .finally(function () {
        //     dialog.close();
        //     sap.ui.core.BusyIndicator.hide(0);
        //     try {
        //       that.byId("_IDGenComboBox3") &&
        //         that.byId("_IDGenComboBox3").getBinding("items").refresh();
        //     } catch (e) {}
        //   });

        /// NEW CODE
        var that = this;

        // Clear summary models / inputs first (keep UI consistent)
        var jsonRefresh = new sap.ui.model.json.JSONModel([]);
        this.getView().setModel(jsonRefresh, "OzetList");
        this.getView().setModel(jsonRefresh, "OzetPopupList");
        ["_id22", "_id24", "_id26", "_IDGenFeedInput1"].forEach(function (id) {
          that.byId(id) &&
            that.byId(id).setValue(id === "_IDGenFeedInput1" ? "" : "0");
        });
        that.byId("_IDGenComboBox3") &&
          that.byId("_IDGenComboBox3").setSelectedKey("");
        var oSelection = this.getModel("selectionModel");
        oSelection.setProperty("/OrderDelete", false);
        oSelection.setProperty("/Enabled", false);
        oSelection.setProperty("/TelPaym", "");
        oSelection.setProperty("/MailPaym", "");

        // read customer early to avoid leaving dialog open on early return
        var cari =
          (this.getView().byId("_idMusteri") &&
            this.getView().byId("_idMusteri").getValue()) ||
          "";
        if (!cari) {
          sap.m.MessageToast.show("Müşteri giriniz");
          return;
        }

        // manage a single controller-level busy dialog instance
        try {
          if (this._busyDialog) {
            try {
              this._busyDialog.close();
              this._busyDialog.destroy();
            } catch (ignore) {}
            this._busyDialog = null;
          }
          this._busyDialog = new sap.m.BusyDialog({
            text: "Müşteri Yükleniyor...",
          });
          this._busyDialog.open();
        } catch (err) {
          // fallback to BusyIndicator if BusyDialog cannot be opened
          sap.ui.core.BusyIndicator.show(0);
        }

        var closeBusy = function () {
          try {
            if (that._busyDialog) {
              that._busyDialog.close();
              that._busyDialog.destroy();
              that._busyDialog = null;
            }
          } catch (ignore) {}
        };

        var oDataModel =
          this.getView().getModel() ||
          this._serviceModel ||
          new sap.ui.model.odata.v2.ODataModel(
            "/sap/opu/odata/sap/ZFIO_TELSEL_CUST_MANAGE_SRV_01/",
            true,
          );

        sap.ui.core.BusyIndicator.show(0);

        var readPromise = function (path, filters) {
          return new Promise(function (resolve, reject) {
            oDataModel.read(path, {
              filters: filters || [],
              success: resolve,
              error: reject,
            });
          });
        };

        var filtersByCustomer = [
          new sap.ui.model.Filter(
            "idMusteri",
            sap.ui.model.FilterOperator.EQ,
            cari,
          ),
        ];

        Promise.all([
          readPromise("/SiparisSet", filtersByCustomer),
          readPromise("/OdemeSet", filtersByCustomer),
          readPromise("/CariSet('" + cari + "')"),
        ])
          .then(function (results) {
            var siparisData =
              results[0] && results[0].results ? results[0] : { results: [] };
            var odemeData =
              results[1] && results[1].results ? results[1] : { results: [] };
            var cariData = results[2] || {};

            // SiparisList
            var jsonSiparis = new sap.ui.model.json.JSONModel();
            siparisData = that._normalizeSiparisData(siparisData);
            jsonSiparis.setData(siparisData);
            that.getView().setModel(jsonSiparis, "SiparisList");

            if (siparisData.results && siparisData.results.length > 0) {
              oSelection.setProperty(
                "/FirstDay",
                siparisData.results[0].FirstDay,
              );
              oSelection.setProperty(
                "/SecondDay",
                siparisData.results[0].SecondDay,
              );
              oSelection.setProperty(
                "/ThirdDay",
                siparisData.results[0].ThirdDay,
              );
              if (
                oSelection.oData &&
                oSelection.oData.EdVisible === true &&
                that.getView().byId("_IDGenComboBox3").getValue() !==
                  "Yeni Sip." &&
                that.getView().byId("_IDGenComboBox3").getValue() !== ""
              ) {
                oSelection.setProperty("/OrderDelete", true);
              }
            }

            // OdemeList
            var jsonOdeme = new sap.ui.model.json.JSONModel();
            jsonOdeme.setData(odemeData);
            that.getView().setModel(jsonOdeme, "OdemeList");
            if (odemeData.results && odemeData.results.length > 0) {
              oSelection.setProperty(
                "/TelPaym",
                odemeData.results[0].Telefon || "",
              );
              oSelection.setProperty(
                "/MailPaym",
                odemeData.results[0].Email || "",
              );
            }

            // cari related
            if (cariData) {
              var set = function (k, v) {
                oSelection.setProperty(k, v || "");
              };
              set("/ToplamBakiye", cariData.ToplamBakiye);
              set("/ToplamBak", cariData.ToplamBakiye);
              set("/VadeBorc", cariData.VadeBorc || 0.0);
              set("/Email", cariData.Email);
              set("/Telefon", cariData.Telefon);
              set("/Kanal", cariData.Kanal);
              set("/VadeGun", cariData.VadeGun || 0);
              set("/KanalMudur", cariData.KanalMudur);
              set("/Operasyon", cariData.Operasyon);
              // PU-20338
              // set("/Organizasyon", cariData.Organizasyon);
              set("/OperasyonMudur", cariData.OperasyonMudur);
              // PU-20338
              // set("/OrganizasyonMudur", cariData.OrganizasyonMudur);
              set("/BolgeMudur", cariData.BolgeMudur);
              set("/Plasiyer", cariData.Plasiyer);
              // PU-20338
              set("/Telsel", cariData.Telsel);
              set("/MusteriKanal", cariData.MusteriKanal);
              // Yeni tasarım: müşteri düzeyi iletişim tercihi
              set("/CariTercih", cariData.IletisimTercih);
              set("/CariTercihKayitli", cariData.IletisimTercih);
              set("/Ed", cariData.Ed);
              if (!cariData.Ed) {
                oSelection.setProperty("/EdVisible", false);
              }
            }
            // Yeni tasarım: müşteri notları
            // (mail alıcısı iletişim listesi yenilenince onIletisimUpdateFinished'de belirlenir)
            that._loadMusteriNotlari(cari);

            // refresh bindings filtered by customer
            try {
              var binds = [
                that.byId("_IDGenComboBox3") &&
                  that.byId("_IDGenComboBox3").getBinding("items"),
                that.byId("_idCBoxPerson") &&
                  that.byId("_idCBoxPerson").getBinding("items"),
                that.byId("_IDGenList2") &&
                  that.byId("_IDGenList2").getBinding("items"),
                that.byId("_IDGenList3") &&
                  that.byId("_IDGenList3").getBinding("items"),
              ].filter(Boolean);

              var filterObj = [
                new sap.ui.model.Filter(
                  "idMusteri",
                  sap.ui.model.FilterOperator.EQ,
                  cari,
                ),
              ];
              binds.forEach(function (b) {
                b.filter(new sap.ui.model.Filter(filterObj, true));
                b.refresh && b.refresh();
              });

              if (
                oSelection.oData &&
                oSelection.oData.SevkiyatVisible === true
              ) {
                var sOP =
                  that.byId("_IDGenList6") &&
                  that.byId("_IDGenList6").getBinding("items");
                sOP && sOP.filter(new sap.ui.model.Filter(filterObj, true));
              }

              var reportHeader =
                that.byId("idReportHeaderTable") &&
                that.byId("idReportHeaderTable").getBinding("items");
              reportHeader &&
                reportHeader.filter(
                  new sap.ui.model.Filter(
                    [
                      new sap.ui.model.Filter(
                        "Kunnr",
                        sap.ui.model.FilterOperator.EQ,
                        cari,
                      ),
                    ],
                    true,
                  ),
                );
            } catch (ex) {
              // ensure busy closed on unexpected error during binding refresh
              closeBusy();
            }

            // UI state
            oSelection.setProperty("/UrunPanelExpanded", true);
            oSelection.setProperty("/Panel2", true);
            oSelection.setProperty("/Panel3", true);
            oSelection.setProperty("/Panel4", true);
            oSelection.setProperty("/UrunPanelVisible", true);
            oSelection.setProperty("/SelectionScreenPanelExpanded", true);
            if (oSelection.oData && oSelection.oData.OPVisible === true) {
              oSelection.setProperty("/OPVisible", true);
              oSelection.setProperty("/Panel6", true);
            }
            // PU-20338
            if (oSelection.oData && oSelection.oData.SevkiyatVisible === true) {
              oSelection.setProperty("/OPSevkText", "Dist.Sevk.Günleri");
            } else {
              oSelection.setProperty("/OPSevkText", "Kanal");
            }

            // default delivery date calculation
            try {
              var today = new Date();
              var day = today.getDay();
              var numberOfDaysToAdd = 1;
              if (oSelection.oData && oSelection.oData.OPVisible === true) {
                var numberOfDays = parseFloat(
                  (cariData && cariData.NumberOfDays) || 1,
                );
                if (day !== 7) {
                  numberOfDaysToAdd = day > 4 ? numberOfDays + 1 : numberOfDays;
                }
              } else {
                if (day === 6) numberOfDaysToAdd = 2;
              }
              var dateFormat = sap.ui.core.format.DateFormat.getDateInstance({
                pattern: "dd-MM-yyyy",
              });
              today.setDate(today.getDate() + numberOfDaysToAdd);
              var dateFormatted = dateFormat.format(today);
              that.getView().byId("idDate1") &&
                that.getView().byId("idDate1").setValue(dateFormatted);
              oSelection.setProperty("/Vdatu", dateFormatted);
            } catch (ex) {
              // ignore but ensure busy is closed
              closeBusy();
            }
          })
          .catch(function (err) {
            closeBusy();
            try {
              var errObj = JSON.parse(err.responseText);
              var msg =
                errObj.error &&
                errObj.error.message &&
                errObj.error.message.value
                  ? errObj.error.message.value
                  : "Hata";
              sap.m.MessageBox.alert(msg, {
                icon: sap.m.MessageBox.Icon.ERROR,
                title: that
                  .getView()
                  .getModel("i18n")
                  .getResourceBundle()
                  .getText("hataUyari"),
              });
            } catch (e) {}
          })
          .finally(function () {
            closeBusy();
            sap.ui.core.BusyIndicator.hide(0);
            try {
              that.byId("_IDGenComboBox3") &&
                that.byId("_IDGenComboBox3").getBinding("items").refresh();
            } catch (e) {}
          });
      },
      onPressMalzemeListesi: function (e) {
        var cari = this.getView().byId("_idMusteri").getValue();
        this.onSetSelectionModel();
        this.byId("_idMusteri").setValue(cari);
        this.byId("idInputMusteri").setValue(cari);
        this.getMusteriRefresh();
      },

      getMusteriRefresh: function () {
        var cari =
          (this.getView().byId("_idMusteri") &&
            this.getView().byId("_idMusteri").getValue()) ||
          "";
        if (!cari) return;
        var that = this;
        var oSelection = this.getModel("selectionModel");
        var oDataModel =
          this.getView().getModel() ||
          this._serviceModel ||
          new sap.ui.model.odata.v2.ODataModel(
            "/sap/opu/odata/sap/ZFIO_TELSEL_CUST_MANAGE_SRV_01/",
            true,
          );

        sap.ui.core.BusyIndicator.show(0);
        var read = function (sPath) {
          return new Promise(function (resolve, reject) {
            oDataModel.read(sPath, { success: resolve, error: reject });
          });
        };

        read("/MusteriSet('" + cari + "')")
          .then(function (oData) {
            var newKunnr = (cari || "").replace(/^0+/, "");
            if (oData && oData.Name) {
              oSelection.setProperty("/AgEnabled", true);
              oSelection.setProperty("/Kunnr", newKunnr);
              oSelection.setProperty("/Name", oData.Name);
              oSelection.setProperty("/SicilId", oData.idTemsilci);
              oSelection.setProperty("/SicilAd", oData.TemsilciAdi);
              if (oData.SevkiyatDay === "X") {
                oSelection.setProperty("/OPVisible", true);
                oSelection.setProperty("/OPMusSip", "Müşteri Sip.");
                oSelection.setProperty("/Panel6", true);
              }
              oSelection.setProperty(
                "/SevkiyatVisible",
                !!oData.SevkiyatVisible,
              );
              // PU-20338
              if (oData.SevkiyatVisible === true) {
                oSelection.setProperty("/OPSevkText", "Dist.Sevk.Günleri");
              } else {
                oSelection.setProperty("/OPSevkText", "Kanal");
              }
              try {
                var button = sap.ui.getCore().byId(that.createId("idRBMus"));
                sap.ui
                  .getCore()
                  .byId(that.createId("rbGMain"))
                  .setSelectedButton(button);
              } catch (e) {}
              oSelection.setProperty("/SicilVisible", false);
              oSelection.setProperty("/MusteriVisible", true);
              // yükle
              that.onPressMalzemeListesiNew();
            } else if (oData && oData.TemsilciAdi) {
              oSelection.setProperty("/SicilId", oData.idTemsilci);
              oSelection.setProperty("/SicilAd", oData.TemsilciAdi);
              if (oData.SevkiyatDay === "X") {
                oSelection.setProperty("/OPVisible", true);
                oSelection.setProperty("/OPMusSip", "Müşteri Sip.");
                oSelection.setProperty("/Panel6", true);
              }
              oSelection.setProperty(
                "/SevkiyatVisible",
                !!oData.SevkiyatVisible,
              );
              // PU-20338
              if (oData.SevkiyatVisible === true) {
                oSelection.setProperty("/OPSevkText", "Dist.Sevk.Günleri");
              } else {
                oSelection.setProperty("/OPSevkText", "Kanal");
              }
              try {
                var btn = sap.ui.getCore().byId(that.createId("idRBMus"));
                sap.ui
                  .getCore()
                  .byId(that.createId("rbGMain"))
                  .setSelectedButton(btn);
              } catch (e) {}
              oSelection.setProperty("/SicilVisible", false);
              oSelection.setProperty("/MusteriVisible", true);
            }
          })
          .catch(function () {})
          .finally(function () {
            // dialog.close();
            sap.ui.core.BusyIndicator.hide(0);
          });
      },

      getSiparisList: function () {
        var openOrder = this.getView().byId("_IDGenComboBox3").getValue();
        var cari = this.getView().byId("_idMusteri").getValue();

        // Validate required parameters
        if (!cari) {
          sap.m.MessageToast.show("Müşteri seçiniz");
          return;
        }
        if (!openOrder || openOrder === "Yeni Sip.") {
          sap.m.MessageToast.show("Sipariş seçiniz");
          return;
        }

        var that = this;
        var oSelection = this.getModel("selectionModel");

        // Reuse controller-level busy dialog instance to prevent memory leaks
        if (!this._busyDialogList) {
          this._busyDialogList = new sap.m.BusyDialog({
            text: "Veriler yükleniyor...",
          });
        }
        this._busyDialogList.open();

        // ComboBox binding refresh
        var acikSip =
          that.byId("_IDGenComboBox3") &&
          that.byId("_IDGenComboBox3").getBinding("items");
        if (acikSip) {
          acikSip.filter(
            new sap.ui.model.Filter(
              [
                new sap.ui.model.Filter(
                  "idMusteri",
                  sap.ui.model.FilterOperator.EQ,
                  cari,
                ),
              ],
              true,
            ),
          );
          acikSip.refresh && acikSip.refresh();
        }

        var oDataModel =
          this.getView().getModel() ||
          this._serviceModel ||
          new sap.ui.model.odata.v2.ODataModel(
            "/sap/opu/odata/sap/ZFIO_TELSEL_CUST_MANAGE_SRV_01/",
            true,
          );

        oDataModel.read("/SiparisSet", {
          urlParameters: {
            $select:
              "Matnr,Maktx,Menge,Meins,SiparisTutar,FirstDay,SecondDay,ThirdDay,Onerilen,UrunGrp,UrunGrpTxt,Vbeln,Pen,TpmProd,AylikHedef,HedefGerc,FirstDayAdet,SecondDayAdet,Koli,MinSipAdt",
          },
          filters: [
            new sap.ui.model.Filter(
              "idMusteri",
              sap.ui.model.FilterOperator.EQ,
              cari,
            ),
            new sap.ui.model.Filter(
              "Vbeln",
              sap.ui.model.FilterOperator.EQ,
              openOrder,
            ),
          ],
          success: function (oData) {
            try {
              // Set model data directly (no need for double setting)
              var jsonData = new sap.ui.model.json.JSONModel();
              jsonData.setSizeLimit(10000000);
              jsonData.setData(
                that._normalizeSiparisData(
                  oData && oData.results ? oData : { results: [] },
                ),
              );
              that.getView().setModel(jsonData, "SiparisList");

              // Update selection model with delivery days
              if (oData.results && oData.results.length > 0) {
                oSelection.setProperty("/FirstDay", oData.results[0].FirstDay);
                oSelection.setProperty(
                  "/SecondDay",
                  oData.results[0].SecondDay,
                );
                oSelection.setProperty("/ThirdDay", oData.results[0].ThirdDay);
              }

              // Load report header data
              that.getReportHeader();
            } catch (ex) {
              sap.m.MessageBox.error(
                "Veri işlenirken hata oluştu: " + ex.message,
              );
            } finally {
              that._busyDialogList && that._busyDialogList.close();
            }
          },
          error: function (oError) {
            that._busyDialogList && that._busyDialogList.close();

            var errMessage = oError.message;
            try {
              var parsed = JSON.parse(oError.responseText);
              errMessage =
                parsed.error &&
                parsed.error.message &&
                parsed.error.message.value
                  ? parsed.error.message.value
                  : errMessage;
            } catch (e) {}

            sap.m.MessageBox.alert(errMessage, {
              icon: sap.m.MessageBox.Icon.ERROR,
              title: that
                .getView()
                .getModel("i18n")
                .getResourceBundle()
                .getText("hataUyari"),
            });
          },
        });
      },

      onSetSelectionModel: function () {
        // Calculate default delivery date
        var today = new Date();
        var day = today.getDay();
        var numberOfDaysToAdd = 1;
        // If Saturday, add 2 days to skip weekend
        if (day === 6) {
          numberOfDaysToAdd = 2;
        }
        var dateFormat = sap.ui.core.format.DateFormat.getDateInstance({
          pattern: "dd-MM-yyyy",
        });
        today.setDate(today.getDate() + numberOfDaysToAdd);
        var defaultDate = dateFormat.format(today);

        this.selectionModel = new sap.ui.model.json.JSONModel({
          // cari hesap bilgileri
          ToplamBakiye: "",
          Email: "",
          Tel: "",
          Kanal: "",
          KanalMudur: "",
          MinSipAdtVisible: false,
          Operasyon: "",
          OperasyonMudur: "",
          Organizasyon: "",
          OrganizasyonMudur: "",
          BolgeMudur: "",
          Ed: "",
          EdVisible: true,
          Plasiyer: "",
          // PU-20338
          Telsel: "",
          MusteriKanal: "",
          // Yeni tasarım: iletişim tercihi (T / M / B)
          CariTercih: "",
          CariTercihKayitli: "",
          VHTercih: "T",
          OrderDelete: false,
          UrunGrp: "",
          UrunGrpTxt: "",
          FirstDay: "",
          SecondDay: "",
          ThirdDay: "",
          SevkiyatDay: "",
          SevkiyatVisible: false,
          Kunnr: "",
          Name: "",
          InitialAgentId: "",
          SicilId: "",
          SicilAd: "",
          SicilName2: "",
          // Token:"",
          Net: "",
          Kdv: "",
          Currency: "TRY",
          Uom: "KG",
          Agirlik: "",
          Aciklama: "",
          BelgeAciklama: "",
          BelAcik1: " no'lu sipariş ",
          BelAcik2: " onayı ",
          BelAcik3: " tarafından alınmıştır.",
          ToplamSiparis: "",
          ToplamSiparisKdv: "",
          ToplamBak: 0.0,
          DigerTutar: 0.0,
          VadeBorc: 0.0,
          VadeGun: 0.0,
          TelPaym: "",
          MailPaym: "",
          SyUname: sap.ushell.Container.getService("UserInfo").getId(),
          SelectionScreenPanelExpanded: true,
          OPVisible: false,
          OPSevkText: "",
          MusteriSip: "",
          Panel1: false,
          Panel2: false,
          Panel3: false,
          Panel4: false,
          Panel6: false,
          UrunPanelExpanded: false,
          UrunPanelVisible: false,
          Enabled: false,
          AgEnabled: false,
          SipTamam: false,
          SicilVisible: true,
          MusteriVisible: false,
          DisplayMode: true,
          Vdatu: defaultDate,
          //visiting hours --start--
          Query: "",
          VHName: "",
          VHEmail: "",
          VHTelefon: "",
          VHKisiNot: "",
          MOAB1: "00:00:00",
          MOBI1: "00:00:00",
          MOAB2: "00:00:00",
          MOBI2: "00:00:00",
          DIAB1: "00:00:00",
          DIBI1: "00:00:00",
          DIAB2: "00:00:00",
          DIBI2: "00:00:00",
          MIAB1: "00:00:00",
          MIBI1: "00:00:00",
          MIAB2: "00:00:00",
          MIBI2: "00:00:00",
          DOAB1: "00:00:00",
          DOBI1: "00:00:00",
          DOAB2: "00:00:00",
          DOBI2: "00:00:00",
          FRAB1: "00:00:00",
          FRBI1: "00:00:00",
          FRAB2: "00:00:00",
          FRBI2: "00:00:00",
          SAAB1: "00:00:00",
          SABI1: "00:00:00",
          SAAB2: "00:00:00",
          SABI2: "00:00:00",
          KisiNot: "",
          //visiting hours --end--
        });
        this.getView().setModel(this.selectionModel, "selectionModel");
      },
      onSetDetailModel: function () {
        var e = new sap.ui.model.json.JSONModel({
          UrunGrp: "",
          Matnr: "",
          Maktx: "",
          Menge: "",
          Meins: "",
          Ntgew: "",
          Gewei: "",
        });
        this.getView().setModel(e, "detailModel");
      },
      onPressOpenOrder: function (e) {
        // var l = this.getModel("selectionModel");

        // var jsonRefresh = new sap.ui.model.json.JSONModel();
        // //jsonData.setDefaultBindingMode(sap.ui.model.BindingMode.OneWay);
        // jsonRefresh.setData([]);
        // this.getView().setModel(jsonRefresh, "OzetList");
        // this.getView().setModel(jsonRefresh, "OzetPopupList");

        // this.byId("_id22").setValue("0");
        // this.byId("_id24").setValue("0");
        // this.byId("_id26").setValue("0");
        // this.byId("_IDGenFeedInput1").setValue("");

        // var openOrder = this.getView().byId("_IDGenComboBox3").getValue();
        // var openOrderVdatu = this.getView()
        //   .byId("_IDGenComboBox3")
        //   .getSelectedKey();

        // l.setProperty("/Enabled", false);
        // l.setProperty("/TelPaym", "");
        // l.setProperty("/MailPaym", "");

        // var cari = this.getView().byId("_idMusteri").getValue();
        // var that = this;
        // var SAPoData = new sap.ui.model.odata.v2.ODataModel(
        //   "/sap/opu/odata/sap/ZFIO_TELSEL_CUST_MANAGE_SRV_01/",
        //   true
        // );

        // sap.ui.core.BusyIndicator.show(0);
        // var jsonData = new sap.ui.model.json.JSONModel();
        // //jsonData.setDefaultBindingMode(sap.ui.model.BindingMode.OneWay);
        // jsonData.setSizeLimit("10000000");
        // SAPoData.read("/SiparisSet", {
        //   filters: [
        //     new sap.ui.model.Filter(
        //       "idMusteri",
        //       sap.ui.model.FilterOperator.EQ,
        //       cari
        //     ),
        //     new sap.ui.model.Filter(
        //       "Vbeln",
        //       sap.ui.model.FilterOperator.EQ,
        //       openOrder
        //     ),
        //   ],
        //   success: function (oData, oResponse) {
        //     sap.ui.core.BusyIndicator.hide(0);
        //     if (oData.results && oData.results.length > 0) {
        //       jsonData.setData(oData);
        //       that.getView().setModel(jsonData, "SiparisList");

        //       l.setProperty("/FirstDay", oData.results[0].FirstDay);
        //       l.setProperty("/SecondDay", oData.results[0].SecondDay);
        //       l.setProperty("/ThirdDay", oData.results[0].ThirdDay);
        //       if (l.oData.EdVisible == true) {
        //         l.setProperty("/OrderDelete", true);
        //       }
        //     } else {
        //       jsonData.setData([]);
        //       that.getView().setModel(jsonData, "SiparisList");
        //     }
        //   },
        //   error: function (oError) {
        //     try {
        //       var errMessage = JSON.parse(oError.responseText);
        //       errMessage = errMessage.error.message.value;
        //     } catch (e) {
        //       errMessage = oError.message;
        //     }
        //     sap.m.MessageBox.alert(errMessage, {
        //       icon: sap.m.MessageBox.Icon.ERROR,
        //       title: this.getView()
        //         .getModel("i18n")
        //         .getResourceBundle()
        //         .getText("hataUyari"),
        //     });
        //     sap.ui.core.BusyIndicator.hide(0);
        //   },
        // });

        // var jsonDataPaym = new sap.ui.model.json.JSONModel();
        // jsonDataPaym.setSizeLimit("10000000");
        // SAPoData.read("/OdemeSet", {
        //   filters: [
        //     new sap.ui.model.Filter(
        //       "idMusteri",
        //       sap.ui.model.FilterOperator.EQ,
        //       cari
        //     ),
        //   ],
        //   success: function (oDataPaym, oResponsePaym) {
        //     sap.ui.core.BusyIndicator.hide(0);
        //     if (oDataPaym.results && oDataPaym.results.length > 0) {
        //       jsonDataPaym.setData(oDataPaym);
        //       that.getView().setModel(jsonDataPaym, "OdemeList");
        //       l.setProperty("/TelPaym", oDataPaym.results[0].Telefon);
        //       l.setProperty("/MailPaym", oDataPaym.results[0].Email);
        //     } else {
        //       jsonDataPaym.setData([]);
        //       that.getView().setModel(jsonDataPaym, "OdemeList");
        //     }
        //   },
        //   error: function (oErrorPaym) {
        //     sap.ui.core.BusyIndicator.hide(0);
        //   },
        // });

        // var that = this;
        // var a = true;
        // if (this.selectionModel.oData.Kunnr == "") {
        //   var i = "Müşteri giriniz";
        //   sap.m.MessageToast.show(i);
        //   sap.ui.core.BusyIndicator.hide(0);
        // } else {
        //   var o = this;

        //   var acikSip = that.byId("_IDGenComboBox3").getBinding("items");
        //   var r = that.byId("_idCBoxPerson").getBinding("items");
        //   var p = that.byId("_IDGenList2").getBinding("items");
        //   var s = that.byId("_IDGenList3").getBinding("items");
        //   if (this.selectionModel.oData.SevkiyatVisible == true) {
        //     var sOP = that.byId("_IDGenList6").getBinding("items");
        //   }
        //   // if (this.selectionModel.oData.OPVisible == true) {
        //   var reportHeader = that
        //     .byId("idReportHeaderTable")
        //     .getBinding("items");
        //   // }

        //   var n = [];
        //   var nReport = [];

        //   var cari = o.getView().byId("_idMusteri").getValue();
        //   n.push(
        //     new sap.ui.model.Filter(
        //       "idMusteri",
        //       sap.ui.model.FilterOperator.EQ,
        //       cari
        //     )
        //   );
        //   nReport.push(
        //     new sap.ui.model.Filter(
        //       "Kunnr",
        //       sap.ui.model.FilterOperator.EQ,
        //       cari
        //     )
        //   );
        //   // var initial = "initial";
        //   // nReport.push(
        //   //   new sap.ui.model.Filter(
        //   //     "Erdat",
        //   //     sap.ui.model.FilterOperator.EQ,
        //   //     initial
        //   //   )
        //   // );
        //   var oModel = new sap.ui.model.odata.v2.ODataModel(
        //     "/sap/opu/odata/sap/ZFIO_TELSEL_CUST_MANAGE_SRV_01/",
        //     true
        //   );

        //   acikSip.filter(new sap.ui.model.Filter(n, true));
        //   r.filter(new sap.ui.model.Filter(n, true));
        //   p.filter(new sap.ui.model.Filter(n, true));
        //   s.filter(new sap.ui.model.Filter(n, true));
        //   if (this.selectionModel.oData.SevkiyatVisible == true) {
        //     sOP.filter(new sap.ui.model.Filter(n, true));
        //   }
        //   // if (this.selectionModel.oData.OPVisible == true) {
        //   reportHeader.filter(new sap.ui.model.Filter(nReport, true));
        //   // }

        //   var numberOfDays = 1;
        //   var numberOfDaysToAdd = 1;
        //   var today = new Date();
        //   var day = today.getDay();

        //   oModel.read("/CariSet('" + cari + "')", {
        //     success: function (oData, oResponse) {
        //       l.setProperty("/ToplamBakiye", oData.ToplamBakiye);
        //       l.setProperty("/ToplamBak", oData.ToplamBakiye);
        //       l.setProperty("/VadeBorc", oData.VadeBorc);
        //       l.setProperty("/VadeGun", oData.VadeGun);
        //       l.setProperty("/Email", oData.Email);
        //       l.setProperty("/Telefon", oData.Telefon);
        //       // l.setProperty("/KisiNot",oData.KisiNot);
        //       l.setProperty("/Kanal", oData.Kanal);
        //       l.setProperty("/Operasyon", oData.Operasyon);
        //       l.setProperty("/Organizasyon", oData.Organizasyon);
        //       l.setProperty("/KanalMudur", oData.KanalMudur);
        //       l.setProperty("/OperasyonMudur", oData.OperasyonMudur);
        //       l.setProperty("/OrganizasyonMudur", oData.OrganizasyonMudur);
        //       l.setProperty("/BolgeMudur", oData.BolgeMudur);
        //       l.setProperty("/Plasiyer", oData.Plasiyer);
        //       l.setProperty("/Ed", oData.Ed);
        //       if (oData.Ed == "") {
        //         l.setProperty("/EdVisible", false);
        //       }
        //       if (l.oData.OPVisible == true) {
        //         numberOfDays = parseFloat(oData.NumberOfDays);

        //         if (day != "7") {
        //           if (day > "4") {
        //             numberOfDaysToAdd = numberOfDays + 1;
        //           } else {
        //             numberOfDaysToAdd = numberOfDays;
        //           }
        //         }

        //         var dateFormat2 = sap.ui.core.format.DateFormat.getDateInstance(
        //           {
        //             pattern: "dd-MM-yyyy",
        //           }
        //         );
        //         today.setDate(today.getDate() + numberOfDaysToAdd);
        //         var dateFormatted2 = dateFormat2.format(today);
        //         if (openOrderVdatu !== "") {
        //           that.getView().byId("idDate1").setValue(openOrderVdatu);
        //           l.setProperty("/Vdatu", openOrderVdatu);
        //         } else {
        //           that.getView().byId("idDate1").setValue(dateFormatted2);
        //           l.setProperty("/Vdatu", dateFormatted2);
        //         }
        //         openOrderVdatu = "";
        //       }
        //     },
        //     error: function (err) {
        //       alert("Error!");
        //     },
        //   });
        //   sap.ui.core.BusyIndicator.show(0);

        //   acikSip.refresh();
        //   r.refresh();
        //   p.refresh();
        //   s.refresh();
        //   // if (this.selectionModel.oData.OPVisible == true) {
        //   if (this.selectionModel.oData.SevkiyatVisible == true) {
        //     sOP.refresh();
        //     // reportHeader.refresh();
        //   }

        //   l.setProperty("/UrunPanelExpanded", true);
        //   l.setProperty("/Panel2", true);
        //   l.setProperty("/Panel3", true);
        //   l.setProperty("/Panel4", true);
        //   l.setProperty("/UrunPanelVisible", true);
        //   l.setProperty("/SelectionScreenPanelExpanded", true);
        //   if (this.selectionModel.oData.OPVisible == true) {
        //     l.setProperty("/OPVisible", true);
        //     l.setProperty("/Panel6", true);
        //   }
        //   if (this.selectionModel.oData.SevkiyatVisible == true) {
        //     l.setProperty("/OPSevkText", "Dist.Sevk.Günleri");
        //   }
        //   if (openOrder !== "Yeni Sip." && openOrder !== "") {
        //     l.setProperty("/DisplayMode", false);
        //     l.setProperty("/UrunPanelExpanded", false);
        //     jQuery.sap.delayedCall(500, this, function () {
        //       this.onKaydet();
        //     });
        //   } else {
        //     l.setProperty("/DisplayMode", true);
        //     sap.ui.core.BusyIndicator.hide(0);
        //   }

        //   var numberOfDaysToAdd = 1;
        //   var today = new Date();
        //   var day = today.getDay();
        //   if (this.selectionModel.oData.OPVisible == false) {
        //     if (day == "6") {
        //       numberOfDaysToAdd = 2;
        //     }

        //     var dateFormat = sap.ui.core.format.DateFormat.getDateInstance({
        //       pattern: "dd-MM-yyyy",
        //     });
        //     today.setDate(today.getDate() + numberOfDaysToAdd);
        //     var dateFormatted = dateFormat.format(today);
        //     if (openOrderVdatu !== "") {
        //       this.getView().byId("idDate1").setValue(openOrderVdatu);
        //       l.setProperty("/Vdatu", openOrderVdatu);
        //     } else {
        //       this.getView().byId("idDate1").setValue(dateFormatted);
        //       l.setProperty("/Vdatu", dateFormatted);
        //     }
        //     openOrderVdatu = "";
        //   }
        // }
        var that = this;
        var l = this.getModel("selectionModel");

        // clear summaries and inputs
        var jsonRefresh = new sap.ui.model.json.JSONModel([]);
        this.getView().setModel(jsonRefresh, "OzetList");
        this.getView().setModel(jsonRefresh, "OzetPopupList");
        ["_id22", "_id24", "_id26", "_IDGenFeedInput1"].forEach(function (id) {
          that.byId(id) &&
            that.byId(id).setValue(id === "_IDGenFeedInput1" ? "" : "0");
        });

        var openOrder = this.getView().byId("_IDGenComboBox3").getValue();
        var openOrderVdatu = this.getView()
          .byId("_IDGenComboBox3")
          .getSelectedKey();
        var cari = this.getView().byId("_idMusteri").getValue();

        l.setProperty("/Enabled", false);
        l.setProperty("/TelPaym", "");
        l.setProperty("/MailPaym", "");
        l.setProperty("/OrderDelete", false);

        if (!cari) {
          sap.m.MessageToast.show("Müşteri giriniz");
          return;
        }

        var oDataModel =
          this.getView().getModel() ||
          this._serviceModel ||
          new sap.ui.model.odata.v2.ODataModel(
            "/sap/opu/odata/sap/ZFIO_TELSEL_CUST_MANAGE_SRV_01/",
            true,
          );
        sap.ui.core.BusyIndicator.show(0);

        var readPromise = function (path, filters, select) {
          return new Promise(function (resolve, reject) {
            var params = {
              success: resolve,
              error: reject,
            };
            if (filters) {
              params.filters = filters;
            }
            if (select) {
              params.urlParameters = { $select: select };
            }
            oDataModel.read(path, params);
          });
        };

        var filters = [
          new sap.ui.model.Filter(
            "idMusteri",
            sap.ui.model.FilterOperator.EQ,
            cari,
          ),
          new sap.ui.model.Filter(
            "Vbeln",
            sap.ui.model.FilterOperator.EQ,
            openOrder,
          ),
        ];

        Promise.all([
          readPromise(
            "/SiparisSet",
            filters,
            "Matnr,Maktx,Menge,Meins,SiparisTutar,FirstDay,SecondDay,ThirdDay,Onerilen,UrunGrp,UrunGrpTxt,Vbeln,Pen,TpmProd,AylikHedef,HedefGerc,FirstDayAdet,SecondDayAdet,Koli,MinSipAdt",
          ),
          readPromise(
            "/OdemeSet",
            [
              new sap.ui.model.Filter(
                "idMusteri",
                sap.ui.model.FilterOperator.EQ,
                cari,
              ),
            ],
            "Telefon,Email",
          ),
          readPromise(
            "/CariSet('" + cari + "')",
            null,
            // PU-20338
            // "ToplamBakiye,VadeBorc,VadeGun,Email,Telefon,Kanal,Operasyon,Organizasyon,KanalMudur,OperasyonMudur,OrganizasyonMudur,BolgeMudur,Plasiyer,Ed,NumberOfDays",
            "ToplamBakiye,VadeBorc,VadeGun,Email,Telefon,Kanal,Operasyon,Organizasyon,KanalMudur,OperasyonMudur,OrganizasyonMudur,BolgeMudur,Plasiyer,Telsel,MusteriKanal,Ed,NumberOfDays",
          ),
        ])
          .then(function (results) {
            var siparisData =
              results[0] && results[0].results ? results[0] : { results: [] };
            var odemeData =
              results[1] && results[1].results ? results[1] : { results: [] };
            var cariData = results[2] || {};

            var jsonSiparis = new sap.ui.model.json.JSONModel();
            siparisData = that._normalizeSiparisData(siparisData);
            jsonSiparis.setData(siparisData);
            that.getView().setModel(jsonSiparis, "SiparisList");

            if (siparisData.results && siparisData.results.length > 0) {
              l.setProperty("/FirstDay", siparisData.results[0].FirstDay);
              l.setProperty("/SecondDay", siparisData.results[0].SecondDay);
              l.setProperty("/ThirdDay", siparisData.results[0].ThirdDay);
              if (
                l.oData &&
                l.oData.EdVisible === true &&
                openOrder !== "Yeni Sip." &&
                openOrder !== ""
              ) {
                l.setProperty("/OrderDelete", true);
              }
            }

            var jsonOdeme = new sap.ui.model.json.JSONModel();
            jsonOdeme.setData(odemeData);
            that.getView().setModel(jsonOdeme, "OdemeList");
            if (odemeData.results && odemeData.results.length > 0) {
              l.setProperty("/TelPaym", odemeData.results[0].Telefon || "");
              l.setProperty("/MailPaym", odemeData.results[0].Email || "");
            }

            try {
              var acikSip =
                that.byId("_IDGenComboBox3") &&
                that.byId("_IDGenComboBox3").getBinding("items");
              var r =
                that.byId("_idCBoxPerson") &&
                that.byId("_idCBoxPerson").getBinding("items");
              var p =
                that.byId("_IDGenList2") &&
                that.byId("_IDGenList2").getBinding("items");
              var s =
                that.byId("_IDGenList3") &&
                that.byId("_IDGenList3").getBinding("items");
              var nFilters = [
                new sap.ui.model.Filter(
                  "idMusteri",
                  sap.ui.model.FilterOperator.EQ,
                  cari,
                ),
              ];
              acikSip &&
                acikSip.filter(new sap.ui.model.Filter(nFilters, true));
              r && r.filter(new sap.ui.model.Filter(nFilters, true));
              p && p.filter(new sap.ui.model.Filter(nFilters, true));
              s && s.filter(new sap.ui.model.Filter(nFilters, true));
              if (l.oData && l.oData.SevkiyatVisible === true) {
                var sOP =
                  that.byId("_IDGenList6") &&
                  that.byId("_IDGenList6").getBinding("items");
                sOP && sOP.filter(new sap.ui.model.Filter(nFilters, true));
              }
              var reportHeader =
                that.byId("idReportHeaderTable") &&
                that.byId("idReportHeaderTable").getBinding("items");
              reportHeader &&
                reportHeader.filter(
                  new sap.ui.model.Filter(
                    [
                      new sap.ui.model.Filter(
                        "Kunnr",
                        sap.ui.model.FilterOperator.EQ,
                        cari,
                      ),
                    ],
                    true,
                  ),
                );
            } catch (ex) {}

            // set cari fields
            if (cariData) {
              l.setProperty("/ToplamBakiye", cariData.ToplamBakiye || "");
              l.setProperty("/ToplamBak", cariData.ToplamBakiye || "");
              l.setProperty("/VadeBorc", cariData.VadeBorc || 0.0);
              l.setProperty("/VadeGun", cariData.VadeGun || 0);
              l.setProperty("/Email", cariData.Email || "");
              l.setProperty("/Telefon", cariData.Telefon || "");
              l.setProperty("/Kanal", cariData.Kanal || "");
              l.setProperty("/Operasyon", cariData.Operasyon || "");
              // PU-20338
              // l.setProperty("/Organizasyon", cariData.Organizasyon || "");
              l.setProperty("/KanalMudur", cariData.KanalMudur || "");
              l.setProperty("/OperasyonMudur", cariData.OperasyonMudur || "");
              // PU-20338
              // l.setProperty(
              //   "/OrganizasyonMudur",
              //   cariData.OrganizasyonMudur || "",
              // );
              l.setProperty("/BolgeMudur", cariData.BolgeMudur || "");
              l.setProperty("/Plasiyer", cariData.Plasiyer || "");
              // PU-20338
              l.setProperty("/Telsel", cariData.Telsel || "");
              l.setProperty("/MusteriKanal", cariData.MusteriKanal || "");
              l.setProperty("/Ed", cariData.Ed || "");
              if (!cariData.Ed) {
                l.setProperty("/EdVisible", false);
              }

              // date calculation
              try {
                var today = new Date();
                var day = today.getDay();
                var numberOfDaysToAdd = 1;
                if (l.oData && l.oData.OPVisible === true) {
                  var numberOfDays = parseFloat(cariData.NumberOfDays) || 1;
                  if (day !== 7) {
                    numberOfDaysToAdd =
                      day > 4 ? numberOfDays + 1 : numberOfDays;
                  }
                } else {
                  if (day === 6) numberOfDaysToAdd = 2;
                }
                var dateFormat = sap.ui.core.format.DateFormat.getDateInstance({
                  pattern: "dd-MM-yyyy",
                });
                today.setDate(today.getDate() + numberOfDaysToAdd);
                var dateFormatted = dateFormat.format(today);
                if (openOrderVdatu) {
                  that.getView().byId("idDate1") &&
                    that.getView().byId("idDate1").setValue(openOrderVdatu);
                  l.setProperty("/Vdatu", openOrderVdatu);
                } else {
                  that.getView().byId("idDate1") &&
                    that.getView().byId("idDate1").setValue(dateFormatted);
                  l.setProperty("/Vdatu", dateFormatted);
                }
              } catch (ex) {}
            }

            // UI updates
            l.setProperty("/UrunPanelExpanded", true);
            l.setProperty("/Panel2", true);
            l.setProperty("/Panel3", true);
            l.setProperty("/Panel4", true);
            l.setProperty("/UrunPanelVisible", true);
            l.setProperty("/SelectionScreenPanelExpanded", true);
            if (l.oData && l.oData.OPVisible === true) {
              l.setProperty("/OPVisible", true);
              l.setProperty("/Panel6", true);
            }
            // PU-20338
            if (l.oData && l.oData.SevkiyatVisible === true) {
              l.setProperty("/OPSevkText", "Dist.Sevk.Günleri");
            } else {
              l.setProperty("/OPSevkText", "Kanal");
            }

            if (openOrder !== "Yeni Sip." && openOrder !== "") {
              l.setProperty("/DisplayMode", false);
              l.setProperty("/UrunPanelExpanded", false);
              // jQuery.sap.delayedCall(500, that, function () {
              //   that.onKaydet && that.onKaydet();
              // });
            } else {
              l.setProperty("/DisplayMode", true);
            }
          })
          .catch(function (err) {
            try {
              var errObj = JSON.parse(err.responseText);
              var msg =
                errObj.error &&
                errObj.error.message &&
                errObj.error.message.value
                  ? errObj.error.message.value
                  : "Hata";
              sap.m.MessageBox.alert(msg, {
                icon: sap.m.MessageBox.Icon.ERROR,
                title: that
                  .getView()
                  .getModel("i18n")
                  .getResourceBundle()
                  .getText("hataUyari"),
              });
            } catch (e) {}
          })
          .finally(function () {
            sap.ui.core.BusyIndicator.hide(0);
          });
      },

      //// MURATTTT

      onValueHelpMusteri: function (oEvent) {
        const oInput = oEvent.getSource();
        // oInput.setValue(""); // Input'u her açılışta temizle

        const oODataModel = this.getView().getModel("ReportKunnrSH");
        const oJSONModel = new sap.ui.model.json.JSONModel();

        if (!this._oMusteriValueHelpDialog) {
          this._oMusteriValueHelpDialog =
            new sap.ui.comp.valuehelpdialog.ValueHelpDialog({
              title: "🔎 Müşteri Seç",
              supportMultiselect: false,
              supportRanges: false,
              key: "Kunnr",
              descriptionKey: "Name",
              SelectionMode: "Single",
              ok: (oEvt) => this._onDialogOk(oEvt, oInput),
              cancel: () => this._oMusteriValueHelpDialog.close(),
            });

          this._oMusteriValueHelpDialog.setDraggable(true);
          this._oMusteriValueHelpDialog.setResizable(true);
          this._oMusteriValueHelpDialog.setContentWidth("38rem");
          this._oMusteriValueHelpDialog.setContentHeight("26rem");

          this.getView().addDependent(this._oMusteriValueHelpDialog);

          const oSearchInput = new sap.m.Input({
            placeholder: "Müşteri No girin...",
            width: "14rem",
            liveChange: function (oEvent) {
              const sVal = oEvent.getParameter("newValue").trim().toLowerCase();
              const aAll = oJSONModel.getProperty("/allData") || [];

              const aFiltered = aAll.filter((oRow) =>
                oRow.Kunnr?.toLowerCase().startsWith(sVal),
              );

              oJSONModel.setProperty("/results", sVal ? aFiltered : aAll);
              oJSONModel.setProperty("/count", aFiltered.length);

              this._oMusteriValueHelpDialog.setTitle(
                `🔎 Müşteri Seç (${aFiltered.length})`,
              );
            }.bind(this),
          });

          const oBar = new sap.m.Bar({
            contentMiddle: [
              new sap.ui.core.Icon({
                src: "sap-icon://search",
                size: "1.2rem",
                color: "#0a6ed1",
              }),
              oSearchInput,
            ],
            design: "Header",
          });

          this._oMusteriValueHelpDialog.setCustomHeader(oBar);

          // ...existing code...
          // this._oMusteriValueHelpDialog.getTableAsync().then((oTable) => {
          var oTable = this._oMusteriValueHelpDialog.getTable();
          oTable.setModel(oJSONModel);
          oTable.bindRows("/results");
          oTable.addStyleClass("sapUiTableRowAlternating");

          oTable.addColumn(
            new sap.ui.table.Column({
              label: new sap.m.Label({ text: "Müşteri No", design: "Bold" }),
              template: new sap.m.Text({ text: "{Kunnr}" }),
              width: "11rem",
              hAlign: "Left",
            }),
          );

          oTable.addColumn(
            new sap.ui.table.Column({
              label: new sap.m.Label({
                text: "Müşteri Tanımı",
                design: "Bold",
              }),
              template: new sap.m.Text({ text: "{Name}", wrapping: false }),
              width: "21rem",
              hAlign: "Left",
            }),
          );

          oODataModel.read("/ReportKunnrSHSet", {
            success: function (oData) {
              oJSONModel.setData({
                allData: oData.results,
                results: oData.results,
                count: oData.results.length,
              });

              this._oMusteriValueHelpDialog.setTitle(
                `🔎 Müşteri Seç (${oData.results.length})`,
              );
            }.bind(this),
            error: function () {
              sap.m.MessageToast.show("Müşteri verisi alınamadı.");
            },
          });
          // }); // getTableAsync kapandı
          // ...existing code...
        } else {
          // Modeldeki filtrelenmiş veriyi sıfırla
          // const oTable = this._oMusteriValueHelpDialog.getTable();
          //   oTable.setModel(oJSONModel); // <-- BURAYA EKLE
          //   oTable.bindRows("/results"); // <-- BURAYA EKLE
          const model = this._oMusteriValueHelpDialog.getTable().getModel();
          if (model && model.getProperty("/allData")) {
            model.setProperty("/results", model.getProperty("/allData"));
            model.setProperty("/count", model.getProperty("/allData").length);
            this._oMusteriValueHelpDialog.setTitle(
              `🔎 Müşteri Seç (${model.getProperty("/allData").length})`,
            );
          }

          // Arama inputunu temizle
          const aContent = this._oMusteriValueHelpDialog
            .getCustomHeader()
            .getContentMiddle();
          aContent.forEach(function (ctrl) {
            if (ctrl instanceof sap.m.Input) {
              ctrl.setValue("");
            }
          });
        }

        this._oMusteriValueHelpDialog.open();
      },

      _onDialogOk: function (oEvt, oInput) {
        const oToken = oEvt.getParameter("tokens")[0];
        if (oToken) {
          oInput.setValue(`${oToken.getKey()} - ${oToken.getText()}`);
        }
        this._oMusteriValueHelpDialog.close();
        this._oMusteriValueHelpDialog.destroy();
        this._oMusteriValueHelpDialog = null;
      },

      onValueHelpMatnr: function (oEvent) {
        const oInput = oEvent.getSource();
        // oInput.setValue(""); // Input'u her açılışta temizle
        const oODataModel = this.getView().getModel("ReportMatnrSH");
        const oJSONModel = new sap.ui.model.json.JSONModel();

        if (!this._oMatnrValueHelpDialog) {
          this._oMatnrValueHelpDialog =
            new sap.ui.comp.valuehelpdialog.ValueHelpDialog({
              title: "🔎 Malzeme Seç",
              supportMultiselect: false,
              supportRanges: false,
              key: "Matnr",
              descriptionKey: "Maktx",
              SelectionMode: "Single",
              ok: (oEvt) => this._onDialogOkMatnr(oEvt, oInput),
              cancel: () => this._oMatnrValueHelpDialog.close(),
            });

          this._oMatnrValueHelpDialog.setDraggable(true);
          this._oMatnrValueHelpDialog.setResizable(true);
          this._oMatnrValueHelpDialog.setContentWidth("38rem");
          this._oMatnrValueHelpDialog.setContentHeight("26rem");

          this.getView().addDependent(this._oMatnrValueHelpDialog);

          const oSearchInput = new sap.m.Input({
            placeholder: "Malzeme No girin...",
            width: "14rem",
            liveChange: function (oEvent) {
              const sVal = oEvent.getParameter("newValue").trim().toLowerCase();
              const aAll = oJSONModel.getProperty("/allData") || [];

              const aFiltered = aAll.filter((oRow) =>
                oRow.Matnr?.toLowerCase().startsWith(sVal),
              );

              oJSONModel.setProperty("/results", sVal ? aFiltered : aAll);
              oJSONModel.setProperty("/count", aFiltered.length);

              this._oMatnrValueHelpDialog.setTitle(
                `🔎 Malzeme Seç (${aFiltered.length})`,
              );
            }.bind(this),
          });

          const oBar = new sap.m.Bar({
            contentMiddle: [
              new sap.ui.core.Icon({
                src: "sap-icon://search",
                size: "1.2rem",
                color: "#0a6ed1",
              }),
              oSearchInput,
            ],
            design: "Header",
          });

          this._oMatnrValueHelpDialog.setCustomHeader(oBar);

          // getTableAsync yerine getTable kullanımı
          var oTable = this._oMatnrValueHelpDialog.getTable();
          oTable.setModel(oJSONModel);
          oTable.bindRows("/results");
          oTable.addStyleClass("sapUiTableRowAlternating");

          oTable.addColumn(
            new sap.ui.table.Column({
              label: new sap.m.Label({ text: "Malzeme No", design: "Bold" }),
              template: new sap.m.Text({ text: "{Matnr}" }),
              width: "11rem",
              hAlign: "Left",
            }),
          );

          oTable.addColumn(
            new sap.ui.table.Column({
              label: new sap.m.Label({
                text: "Malzeme Tanımı",
                design: "Bold",
              }),
              template: new sap.m.Text({ text: "{Maktx}", wrapping: false }),
              width: "21rem",
              hAlign: "Left",
            }),
          );

          oODataModel.read("/ReportMatnrSHSet", {
            success: function (oData) {
              oJSONModel.setData({
                allData: oData.results,
                results: oData.results,
                count: oData.results.length,
              });

              this._oMatnrValueHelpDialog.setTitle(
                `🔎 Malzeme Seç (${oData.results.length})`,
              );
            }.bind(this),
            error: function () {
              sap.m.MessageToast.show("Malzeme verisi alınamadı.");
            },
          });
        } else {
          // Modeldeki filtrelenmiş veriyi sıfırla

          //  const oTable = this._oMatnrValueHelpDialog.getTable();
          //   oTable.setModel(oJSONModel); // <-- BURAYA EKLE
          //   oTable.bindRows("/results"); // <-- BURAYA EKLE

          const model = this._oMatnrValueHelpDialog.getTable().getModel();
          if (model && model.getProperty("/allData")) {
            model.setProperty("/results", model.getProperty("/allData"));
            model.setProperty("/count", model.getProperty("/allData").length);
            this._oMatnrValueHelpDialog.setTitle(
              `🔎 Malzeme Seç (${model.getProperty("/allData").length})`,
            );
          }

          // Arama inputunu temizle
          const aContent = this._oMatnrValueHelpDialog
            .getCustomHeader()
            .getContentMiddle();
          aContent.forEach(function (ctrl) {
            if (ctrl instanceof sap.m.Input) {
              ctrl.setValue("");
            }
          });
        }

        this._oMatnrValueHelpDialog.open();
      },

      _onDialogOkMatnr: function (oEvt, oInput) {
        const oToken = oEvt.getParameter("tokens")[0];
        if (oToken) {
          oInput.setValue(`${oToken.getKey()} - ${oToken.getText()}`);
        }
        this._oMatnrValueHelpDialog.close();
        this._oMatnrValueHelpDialog.destroy();
        this._oMatnrValueHelpDialog = null;
      },

      ////// MURAT

      setInitialFocus: function (e) {
        this.getView().addEventDelegate(
          {
            onAfterShow: function () {
              setTimeout(
                function () {
                  e.focus();
                }.bind(this),
                0,
              );
            },
          },
          this,
        );
      },
      onSipCancel: function (oEvent) {
        var that = this;

        if (
          this.getView().byId("idReportHeaderTable").getSelectedItems().length <
          1
        ) {
          this.getMessage("satirSec");
          return;
        } else if (
          this.getView().byId("idReportHeaderTable").getSelectedItems().length >
          1
        ) {
          this.getMessage("satirSec2");
          return;
        }
        var i = this.getView().byId("idReportHeaderTable").getSelectedItem();
        var o = i.getBindingContext().getObject();

        var kunnr = this.getView().byId("_idMusteri").getValue();

        if (o.Processed == "X") {
          this.getMessage("errorCancel");
          return;
        } else {
          var text1 = o.Tsblg + " nolu sipariş silinecek, emin misiniz?";

          sap.m.MessageBox.confirm(text1, {
            title: "Bilgilendirme",
            actions: [sap.m.MessageBox.Action.YES, sap.m.MessageBox.Action.NO],
            styleClass: "messageBoxError",
            onClose: function (e) {
              if (e === sap.m.MessageBox.Action.YES) {
                var aFilter = [];
                aFilter.push(
                  new sap.ui.model.Filter(
                    "Erdat",
                    sap.ui.model.FilterOperator.EQ,
                    o.Tsblg,
                  ),
                );

                aFilter.push(
                  new sap.ui.model.Filter(
                    "ReqDate",
                    sap.ui.model.FilterOperator.EQ,
                    "CANCEL",
                  ),
                );

                var reportHeader = that
                  .byId("idReportHeaderTable")
                  .getBinding("items");
                reportHeader.filter(new sap.ui.model.Filter(aFilter, true));
                reportHeader.refresh();
              } else {
                sap.m.MessageToast.show("Sipariş silinmedi!");
              }
            },
          });
          jQuery.sap.delayedCall(1500, this, function () {
            this.getReportHeader();
          });
        }
        sap.ui.core.BusyIndicator.hide(0);
      },
      getReportHeader: function (oEvent) {
        var aFilter = [];
        var akunnr =
          this.byId("idInputMusteri")?.getValue()?.trim().split(" - ")[0] || "";
        // var akunnr = this.getView().byId("multiComboBox1").getSelectedItems();
        // var amatnr = this.getView().byId("multiComboBox2").getSelectedItems();
        var amatnr =
          this.byId("idInputMatnr")?.getValue()?.trim().split(" - ")[0] || "";
        // var aerdat = this.getView().byId("multiComboBox3").getSelectedItems();

        var oStartDate = this.getView().byId("dateRangeYaratma").getDateValue();
        if (oStartDate) {
          // sap.m.MessageToast.show("Lütfen tarih seçiniz.");
          // return;
          var yyyy = oStartDate.getFullYear();
          var mm = String(oStartDate.getMonth() + 1).padStart(2, "0");
          var dd = String(oStartDate.getDate()).padStart(2, "0");
          // var yaratmaDate = yyyy + mm + dd; // "20250616"
          var yaratmaDate = dd + "-" + mm + "-" + yyyy; // "16-06-2025"
        }

        var oEndDate = this.getView()
          .byId("dateRangeYaratma")
          .getSecondDateValue();
        if (oEndDate) {
          // sap.m.MessageToast.show("Lütfen tarih seçiniz.");
          // return;
          yyyy = oEndDate.getFullYear();
          mm = String(oEndDate.getMonth() + 1).padStart(2, "0");
          dd = String(oEndDate.getDate()).padStart(2, "0");
          // var yaratmaDateEnd = yyyy + mm + dd; // "20250616"
          var yaratmaDateEnd = dd + "-" + mm + "-" + yyyy; // "16-06-2025"
        }

        // var areqDate = this.getView().byId("multiComboBox4").getSelectedItems();

        oStartDate = this.getView().byId("dateRangeTeslim").getDateValue();
        if (oStartDate) {
          // sap.m.MessageToast.show("Lütfen tarih seçiniz.");
          // return;
          yyyy = oStartDate.getFullYear();
          mm = String(oStartDate.getMonth() + 1).padStart(2, "0");
          dd = String(oStartDate.getDate()).padStart(2, "0");
          // var teslimDate = yyyy + mm + dd; // "20250616"
          var teslimDate = dd + "-" + mm + "-" + yyyy; // "16-06-2025"
        }

        oEndDate = this.getView().byId("dateRangeTeslim").getSecondDateValue();
        if (oEndDate) {
          // sap.m.MessageToast.show("Lütfen tarih seçiniz.");
          // return;
          yyyy = oEndDate.getFullYear();
          mm = String(oEndDate.getMonth() + 1).padStart(2, "0");
          dd = String(oEndDate.getDate()).padStart(2, "0");
          // var teslimDateEnd = yyyy + mm + dd; // "20250616"
          var teslimDateEnd = dd + "-" + mm + "-" + yyyy; // "16-06-2025"
        }

        // for (var i = 0; i < akunnr.length; i++) {
        //   var kunnr = akunnr[i].getKey();
        if (akunnr) {
          aFilter.push(
            new sap.ui.model.Filter(
              "Kunnr",
              sap.ui.model.FilterOperator.EQ,
              akunnr,
            ),
          );
        }

        // for (var i = 0; i < amatnr.length; i++) {
        //   var matnr = amatnr[i].getKey();
        if (amatnr) {
          aFilter.push(
            new sap.ui.model.Filter(
              "Matnr",
              sap.ui.model.FilterOperator.EQ,
              amatnr,
            ),
          );
        }

        if (yaratmaDate && yaratmaDateEnd) {
          aFilter.push(
            new sap.ui.model.Filter({
              path: "Erdat",
              operator: sap.ui.model.FilterOperator.BT, // Between
              value1: yaratmaDate, // Başlangıç tarihi
              value2: yaratmaDateEnd, // Bitiş tarihi
            }),
          );
        }
        if (teslimDate && teslimDateEnd) {
          aFilter.push(
            new sap.ui.model.Filter({
              path: "ReqDate",
              operator: sap.ui.model.FilterOperator.BT, // Between
              value1: teslimDate, // Başlangıç tarihi
              value2: teslimDateEnd, // Bitiş tarihi
            }),
          );
        }

        // for (var i = 0; i < aerdat.length; i++) {
        //   var erdat = aerdat[i].getKey();
        //   aFilter.push(
        //     new sap.ui.model.Filter(
        //       "Erdat",
        //       sap.ui.model.FilterOperator.EQ,
        //       erdat
        //     )
        //   );
        // }

        // for (var i = 0; i < areqDate.length; i++) {
        //   var reqdate = areqDate[i].getKey();
        //   aFilter.push(
        //     new sap.ui.model.Filter(
        //       "ReqDate",
        //       sap.ui.model.FilterOperator.EQ,
        //       reqdate
        //     )
        //   );
        // }

        // if (
        //   akunnr.length == 0 &&
        //   amatnr.length == 0
        //   // aerdat.length == 0 &&
        //   // areqDate.length == 0
        // ) {
        //   kunnr = this.getView().byId("_idMusteri").getValue();
        //   aFilter.push(
        //     new sap.ui.model.Filter(
        //       "Kunnr",
        //       sap.ui.model.FilterOperator.EQ,
        //       kunnr
        //     )
        //   );
        // }

        var reportHeader = this.byId("idReportHeaderTable").getBinding("items");
        reportHeader.filter(new sap.ui.model.Filter(aFilter, true));
        reportHeader.refresh();
        var nReport = [];
        var tsblg = "0";
        nReport.push(
          new sap.ui.model.Filter(
            "Tsblg",
            sap.ui.model.FilterOperator.EQ,
            tsblg,
          ),
        );
        var reportItem = this.byId("idReportItemTable").getBinding("items");
        reportItem.filter(new sap.ui.model.Filter(nReport, true));
        reportItem.refresh();
      },
      getReportItem: function (oEvent) {
        var tsblg = oEvent
          .getParameter("listItem")
          .getBindingContext()
          .getObject("Tsblg");
        var nReport = [];
        nReport.push(
          new sap.ui.model.Filter(
            "Tsblg",
            sap.ui.model.FilterOperator.EQ,
            tsblg,
          ),
        );
        var reportItem = this.byId("idReportItemTable").getBinding("items");
        reportItem.filter(new sap.ui.model.Filter(nReport, true));
        reportItem.refresh();
      },

      onKaydet: function (e) {
        var results = [];
        var aData = {};

        var that = this;
        var jsonData = new sap.ui.model.json.JSONModel();
        var oTable = that.byId("lineItemsList");
        var oModel = oTable.getModel("SiparisList");
        var aTmp = oModel.getData();
        for (var i = 0; i < aTmp.results.length; i++) {
          if (aTmp.results[i].Menge > 0) {
            var siparisResult = {};
            siparisResult.Maktx = aTmp.results[i].Maktx;
            siparisResult.Matnr = aTmp.results[i].Matnr;
            siparisResult.Menge = aTmp.results[i].Menge;
            siparisResult.Meins = aTmp.results[i].Meins;
            siparisResult.SiparisTutar = aTmp.results[i].SiparisTutar;
            siparisResult.Currency = "TRY";
            results.push(siparisResult);
          }
        }
        aData.results = results;
        jsonData.setData(aData);
        this.getView().setModel(jsonData, "OzetList");
      },
      closeSum: function () {
        this._valueHelpDialogSum.close();
      },

      saveOrder: function () {
        var that = this;
        if (this.selectionModel.oData.OPVisible == true) {
          this.checkQty();
        } else {
          this.saveInput();
        }
      },

      checkQty: function () {
        var that = this;
        if (this.selectionModel.oData.OPVisible == true) {
          var text3 = "";
          var oModel3 = this.byId("lineItemsList").getModel("SiparisList");
          var rData = oModel3.getData();
          for (var i = 0; i < rData.results.length; i++) {
            if (rData.results[i].Menge > 0) {
              var matnr = parseFloat(rData.results[i].Matnr);
              var adet = parseFloat(rData.results[i].Menge);
              var onerilen = parseFloat(rData.results[i].Onerilen);
              var perc = (onerilen / 100) * 20;
              var max = onerilen + perc;
              var min = onerilen / 2;
              if (onerilen > 0) {
                if (adet > max) {
                  text3 =
                    text3 +
                    matnr +
                    " nolu üründe Kalan Hedefe Göre Önerilen miktarın çok üzerinde sipariş giriş yapıyorsunuz. Emin misiniz?" +
                    "\r\n";
                } else if (adet < min) {
                  text3 =
                    text3 +
                    matnr +
                    " nolu üründe Kalan Hedefe Göre Önerilen miktarın çok altında sipariş giriş yapıyorsunuz. Emin misiniz?" +
                    "\r\n";
                }
              }
            }
          }

          if (text3 !== "") {
            sap.m.MessageBox.confirm(text3, {
              title: "Bilgilendirme",
              actions: [
                sap.m.MessageBox.Action.YES,
                sap.m.MessageBox.Action.NO,
              ],
              styleClass: "messageBoxError",
              onClose: function (e) {
                if (e === sap.m.MessageBox.Action.YES) {
                  that.saveInput();
                }
              },
            });
          } else {
            that.saveInput();
          }
        }
      },

      deleteOrder: function () {
        var l = this.getModel("selectionModel");
        var that = this;
        var openOrder = that.getView().byId("_IDGenComboBox3").getValue();

        if (openOrder !== "Yeni Sip." && openOrder !== "") {
          var text1 = "Sipariş siliniyor, emin misiniz?";
          var text2 = "Sipariş Siliniyor...";

          sap.m.MessageBox.confirm(text1, {
            title: "Bilgilendirme",
            actions: [sap.m.MessageBox.Action.YES, sap.m.MessageBox.Action.NO],
            styleClass: "messageBoxError",
            onClose: function (e) {
              if (e === sap.m.MessageBox.Action.YES) {
                // Reuse dialog instance
                if (!that._busyDialogDelete) {
                  that._busyDialogDelete = new sap.m.BusyDialog({
                    text: text2,
                  });
                } else {
                  that._busyDialogDelete.setText(text2);
                }

                that._busyDialogDelete.open();
                var oModel = that.getView().getModel();
                var idMusteri = that.selectionModel.oData.Kunnr;

                var siparisItem = [];
                var data = {};
                var siparisResult = {};

                siparisResult.idMusteri = idMusteri;
                siparisResult.Matnr = "";
                siparisResult.Menge = "0";
                siparisResult.Meins = "";
                siparisResult.SiparisTutar = "0";
                siparisResult.Kdv = "0";
                siparisItem.push(siparisResult);

                data.MusteriSip = "";
                data.idMusteri = idMusteri;
                data.musteriToSiparis = siparisItem;
                data.ToplamSiparis = "0";
                data.ToplamKdv = "0";
                data.ToplamSiparisKdv = "0";
                data.Vbeln = that.getView().byId("_IDGenComboBox3").getValue();
                // var begda = that.getView().byId("idDate1").getValue();
                data.SevkDate = "delete";

                oModel.create("/MusteriSet", data, {
                  success: function (oData, oResponse) {
                    sap.m.MessageBox.information(oResponse.data.Mesaj, {
                      title: "Bilgilendirme",
                      // id: "messageBoxId1",
                      contentWidth: "100px",
                    });
                    that._busyDialogDelete.close();

                    l.setProperty("/OrderDelete", false);

                    that.byId("_id22").setValue("0");
                    that.byId("_id24").setValue("0");
                    that.byId("_id26").setValue("0");
                    that.byId("_IDGenComboBox3").setValue("");
                    that.getSiparisList();

                    that.byId("_IDGenInput1").setValue("");

                    sap.ui.core.BusyIndicator.hide(0);
                  },
                  error: function (err) {
                    var errorObj1 = JSON.parse(err.responseText);
                    sap.m.MessageBox.error(
                      errorObj1.error.innererror.errordetails[0].message,
                      {
                        title: "HATA",
                        //id: "messageBoxId2",
                        contentWidth: "100px",
                      },
                    );
                    that._busyDialogDelete.close();
                    sap.ui.core.BusyIndicator.hide(0);
                  },
                });
              } else {
                sap.m.MessageToast.show("Sipariş silinemedi!");
              }
            },
          });

          sap.ui.core.BusyIndicator.hide(0);
        }
      },

      saveInput: function () {
        // NOT - MURAT DURGUN

        //  if (aDataOzet.results && aDataOzet.results.length > 0) {
        // demek fiyat hesaplaya basıldı demek
        // burada sipariş yaratılırken fiyat hesaplama yapılmış ise direkt sipariş yaratılıyor

        // if (!aDataOzet.results || aDataOzet.results.length === 0) {
        // demek ise fiyat hesaplaya basılmadan sipariş yaratıldı demek
        // böyle yapıldı çünkü sipariş yaratıldıktan sonra özet popup açılıyor ve orada fiyat bilgileri gösteriliyor

        var that = this;

        var jsonRefresh = new sap.ui.model.json.JSONModel();
        jsonRefresh.setData([]);
        this.getView().setModel(jsonRefresh, "OzetPopupList");

        var oModelOzet = this.getView().getModel("OzetList");
        var aDataOzet = oModelOzet ? oModelOzet.getData() : {};
        if (!aDataOzet.results || aDataOzet.results.length === 0) {
          that.doSimulationPopUp();
        }

        var openOrder = that.getView().byId("_IDGenComboBox3").getValue();

        if (openOrder !== "Yeni Sip." && openOrder !== "") {
          var text1 = "Sipariş güncelleniyor, emin misiniz?";
          var text2 = "Sipariş Güncelleniyor...";
        } else {
          text1 = "Sipariş yaratılıyor, emin misiniz?";
          text2 = "Sipariş Yaratılıyor...";
        }

        sap.m.MessageBox.confirm(text1, {
          title: "Bilgilendirme",
          actions: [sap.m.MessageBox.Action.YES, sap.m.MessageBox.Action.NO],
          styleClass: "messageBoxError",
          onClose: function (e) {
            if (e === sap.m.MessageBox.Action.YES) {
              // Reuse dialog instance
              if (!that._busyDialogSave) {
                that._busyDialogSave = new sap.m.BusyDialog({
                  text: text2,
                });
              } else {
                that._busyDialogSave.setText(text2);
              }

              that._busyDialogSave.open();
              var oModel = that.getView().getModel();
              var oTable = that.byId("lineItemsList");

              var oModel2 = oTable.getModel("SiparisList");
              var aData = oModel2.getData();

              var idMusteri = that.selectionModel.oData.Kunnr;

              var siparisItem = [];
              var data = {};

              for (var i = 0; i < aData.results.length; i++) {
                if (aData.results[i].Menge > 0) {
                  var material = aData.results[i].Matnr;
                  var adet = parseFloat(aData.results[i].Menge).toFixed(2);
                  var birim = aData.results[i].Meins;

                  var siparisResult = {};
                  siparisResult.idMusteri = idMusteri;
                  siparisResult.Matnr = material.toString();
                  siparisResult.Menge = adet;
                  siparisResult.Meins = birim;
                  siparisResult.SiparisTutar = "0";
                  siparisResult.Kdv = "0";

                  siparisItem.push(siparisResult);
                }
              }

              data.MusteriSip = that.selectionModel.oData.MusteriSip;

              // MÜŞTERİ SİPARİŞİ

              data.idMusteri = idMusteri;
              data.musteriToSiparis = siparisItem;
              data.ToplamSiparis = "0";
              data.ToplamKdv = "0";
              data.ToplamSiparisKdv = "0";
              data.Vbeln = that.getView().byId("_IDGenComboBox3").getValue();
              var begda = that.getView().byId("idDate1").getValue();
              // No conversion needed - backend expects dd-MM-yyyy format
              data.SevkDate = begda;

              oModel.create("/MusteriSet", data, {
                success: function (oData, oResponse) {
                  sap.m.MessageBox.information(oResponse.data.Mesaj, {
                    title: "Bilgilendirme",
                    //id: "messageBoxId1",
                    contentWidth: "100px",

                    onClose: function () {
                      jQuery.sap.delayedCall(600, this, function () {
                        if (!that._valueHelpDialogSum) {
                          that._valueHelpDialogSum = sap.ui.xmlfragment(
                            "zfiotelselkokpit.fragment.SumPopup",
                            that,
                          );
                          that.getView().addDependent(that._valueHelpDialogSum);
                        }

                        if (
                          !aDataOzet.results ||
                          aDataOzet.results.length === 0
                        ) {
                          that._valueHelpDialogSum.open();
                        }
                      });
                    },
                  });
                  that._busyDialogSave.close();
                  if (aDataOzet.results && aDataOzet.results.length > 0) {
                    var jsonRefresh = new sap.ui.model.json.JSONModel();
                    jsonRefresh.setData([]);
                    that.getView().setModel(jsonRefresh, "OzetList"); // TEMİZLE

                    that.byId("_id22").setValue("0");
                    that.byId("_id24").setValue("0");
                    that.byId("_id26").setValue("0");
                    that.getSiparisList();
                  }
                  that.byId("_IDGenInput1").setValue("");
                  sap.ui.core.BusyIndicator.hide(0);
                },
                error: function (err) {
                  var ignoredErrorCodes = [
                    "/IWBEP/CX_MGW_BUSI_EXCEPTION",
                    "/IWBEP/CX_MGW_TECH_EXCEPTION",
                  ];

                  var errorMessage = "Sipariş kaydedilemedi";
                  try {
                    var errorObj1 = JSON.parse(err.responseText);
                    if (errorObj1 && errorObj1.error) {
                      if (
                        errorObj1.error.innererror &&
                        errorObj1.error.innererror.errordetails &&
                        errorObj1.error.innererror.errordetails.length > 0
                      ) {
                        // Backend'den dönen tüm hataları tutacağımız dizi
                        var errorMessagesArray = [];

                        // Tüm hata detaylarını dön
                        errorObj1.error.innererror.errordetails.forEach(
                          function (detail) {
                            // Mesaj boş değilse ve dizimizde daha önce eklenmemişse (tekrarları önlemek için) ekle
                            if (
                              ignoredErrorCodes.indexOf(detail.code) === -1 &&
                              detail.message &&
                              errorMessagesArray.indexOf(detail.message) === -1
                            ) {
                              errorMessagesArray.push(detail.message);
                            }
                          },
                        );

                        // Dizideki tüm mesajları aralarına yeni satır (\n) koyarak birleştir
                        if (errorMessagesArray.length > 0) {
                          errorMessage = errorMessagesArray.join("\n\n"); // Daha ferah görünmesi için \n\n kullanılabilir
                        }
                      } else if (errorObj1.error.message) {
                        errorMessage =
                          errorObj1.error.message.value ||
                          errorObj1.error.message;
                      }
                    }
                  } catch (e) {
                    errorMessage = err.message || "Sipariş kaydedilemedi";
                  }

                  sap.m.MessageBox.error(errorMessage, {
                    title: "HATA",
                    //id: "messageBoxId2",
                    // contentWidth'i birden fazla satır geldiğinde düzgün görünmesi için biraz artırabilir veya tamamen kaldırabilirsin
                    contentWidth: "350px",
                  });

                  // var jsonRefresh = new sap.ui.model.json.JSONModel();
                  // jsonRefresh.setData([]);
                  // that.getView().setModel(jsonRefresh, "OzetList"); // TEMİZLE

                  // that.byId("_id22").setValue("0");
                  // that.byId("_id24").setValue("0");
                  // that.byId("_id26").setValue("0");
                  // that.getSiparisList();
                  // that.byId("_IDGenInput1").setValue("");

                  that._busyDialogSave.close();
                  sap.ui.core.BusyIndicator.hide(0);
                },
                // error: function (err) {
                //   var errorMessage = "Sipariş kaydedilemedi";
                //   try {
                //     var errorObj1 = JSON.parse(err.responseText);
                //     if (errorObj1 && errorObj1.error) {
                //       if (errorObj1.error.innererror && errorObj1.error.innererror.errordetails && errorObj1.error.innererror.errordetails[0]) {
                //         errorMessage = errorObj1.error.innererror.errordetails[0].message;
                //       } else if (errorObj1.error.message) {
                //         errorMessage = errorObj1.error.message.value || errorObj1.error.message;
                //       }
                //     }
                //   } catch (e) {
                //     errorMessage = err.message || "Sipariş kaydedilemedi";
                //   }
                //   sap.m.MessageBox.error(errorMessage, {
                //     title: "HATA",
                //     //id: "messageBoxId2",
                //     contentWidth: "100px",
                //   });

                //   // var jsonRefresh = new sap.ui.model.json.JSONModel();
                //   // jsonRefresh.setData([]);
                //   // that.getView().setModel(jsonRefresh, "OzetList"); // TEMİZLE

                //   // that.byId("_id22").setValue("0");
                //   // that.byId("_id24").setValue("0");
                //   // that.byId("_id26").setValue("0");
                //   // that.getSiparisList();
                //   // that.byId("_IDGenInput1").setValue("");

                //   that._busyDialogSave.close();
                //   sap.ui.core.BusyIndicator.hide(0);
                // },
              });
            } else {
              sap.m.MessageToast.show("Sipariş kaydedilmedi!");
            }
          },
        });

        sap.ui.core.BusyIndicator.hide(0);
      },

      onSumPopupClose: function () {
        if (this._valueHelpDialogSum) {
          this._valueHelpDialogSum.close();
          var jsonRefresh = new sap.ui.model.json.JSONModel();
          jsonRefresh.setData([]);
          this.getView().setModel(jsonRefresh, "OzetPopupList"); // TEMİZLE

          this.byId("_id22").setValue("0");
          this.byId("_id24").setValue("0");
          this.byId("_id26").setValue("0");
          this.getSiparisList();
          // this.refreshData();
        }
      },
      refreshData: function () {
        // Logic to refresh the data
        var oTable = this.byId("lineItemsList");
        var oModel = oTable.getModel("SiparisList");

        // Refresh the model data
        if (oModel) {
          oModel.refresh(true); // Force refresh
        }

        // Optionally, you can also refresh other models or data as needed
      },
      /* OLD CODE START - doSimulationPopUp (unoptimized version with nested loops)
      doSimulationPopUp: function () {
        jQuery.sap.delayedCall(300, this, function () {
          var that = this;
          var oModel = that.getView().getModel();
          var oTable = that.byId("lineItemsList");
          var idMusteri = that.selectionModel.oData.Kunnr;
          var oModel2 = oTable.getModel("SiparisList");
          var aData = oModel2.getData();
          var siparisItem = [];
          var data = {};
          for (var i = 0; i < aData.results.length; i++) {
            if (aData.results[i].Menge > 0) {
              var material = aData.results[i].Matnr;
              var adet = parseFloat(aData.results[i].Menge).toFixed(2);
              var birim = aData.results[i].Meins;
              var siparisResult = {};
              siparisResult.idMusteri = idMusteri;
              siparisResult.Matnr = material.toString();
              siparisResult.Menge = adet;
              siparisResult.Meins = birim;
              siparisResult.SiparisTutar = "1";
              siparisResult.Kdv = "0";
              siparisItem.push(siparisResult);
            }
          }
          data.idMusteri = idMusteri;
          data.musteriToSiparis = siparisItem;
          data.ToplamSiparis = "0";
          data.ToplamKdv = "0";
          data.ToplamSiparisKdv = "0";
          var begda = this.getView().byId("idDate1").getValue();
          // Convert date from dd-MM-yyyy to yyyyMMdd for SAP ABAP backend
          if (begda && begda.trim()) {
            var parts = begda.split("-");
            if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
              begda = parts[2] + parts[1] + parts[0]; // yyyyMMdd format
            } else {
              // Invalid format, use today
              var today = new Date();
              var year = today.getFullYear();
              var month = String(today.getMonth() + 1).padStart(2, '0');
              var day = String(today.getDate()).padStart(2, '0');
              begda = year + month + day;
            }
          } else {
            // Empty date, use today
            var today = new Date();
            var year = today.getFullYear();
            var month = String(today.getMonth() + 1).padStart(2, '0');
            var day = String(today.getDate()).padStart(2, '0');
            begda = year + month + day;
          }
          data.SevkDate = begda;
          var a = that.getModel("selectionModel");
          oModel.create("/MusteriSet", data, {
            success: function (oData, oResponse) {
              a.setProperty("/ToplamSiparis", oData.ToplamSiparis);
              a.setProperty("/Kdv", oData.ToplamKdv);
              a.setProperty("/ToplamSiparisKdv", oData.ToplamSiparisKdv);
              var oTableRefresh = that.byId("lineItemsList");
              var oModel3 = oTableRefresh.getModel("SiparisList");
              var aData2 = oModel3.getData();
              // PERFORMANCE ISSUE: Nested loops O(n²) complexity
              for (var y = 0; y < oData.musteriToSiparis.results.length; y++) {
                var material2 = oData.musteriToSiparis.results[y].Matnr;
                var mengeout = oData.musteriToSiparis.results[y].Menge;
                if (mengeout > 0) {
                  for (var i = 0; i < aData2.results.length; i++) {
                    var material = aData2.results[i].Matnr;
                    if (material == material2) {
                      var siptutar = oData.musteriToSiparis.results[y].SiparisTutar;
                      aData2.results[i].SiparisTutar = siptutar;
                      break;
                    }
                  }
                }
              }
              var jsonData = new sap.ui.model.json.JSONModel();
              var resultsPopup = [];
              var aDataPopup = {};
              for (var i = 0; i < aData2.results.length; i++) {
                if (aData2.results[i].SiparisTutar > 0) {
                  var siparisResultPopup = {};
                  siparisResultPopup.Maktx = aData2.results[i].Maktx;
                  siparisResultPopup.Matnr = aData2.results[i].Matnr;
                  siparisResultPopup.Menge = aData2.results[i].Menge;
                  siparisResultPopup.Meins = aData2.results[i].Meins;
                  siparisResultPopup.SiparisTutar = aData2.results[i].SiparisTutar;
                  siparisResultPopup.Currency = "TRY";
                  resultsPopup.push(siparisResultPopup);
                }
              }
              aDataPopup.results = resultsPopup;
              jsonData.setData(aDataPopup);
              that.getView().setModel(jsonData, "OzetPopupList");
            },
            error: function (err) {
              var errorObj1 = JSON.parse(err.responseText);
              sap.m.MessageBox.error(errorObj1.error.innererror.errordetails[0].message, {
                title: "HATA",
                contentWidth: "100px",
              });
              sap.ui.core.BusyIndicator.hide(0);
            },
          });
        });
      },
      OLD CODE END */

      // NEW OPTIMIZED CODE - Performance improvements applied
      doSimulationPopUp: function () {
        return new Promise(
          function (resolve, reject) {
            var that = this;

            // Early validation
            if (
              !that.selectionModel ||
              !that.selectionModel.oData ||
              !that.selectionModel.oData.Kunnr
            ) {
              sap.m.MessageBox.error("Müşteri seçimi yapılmamış.", {
                title: "HATA",
              });
              reject(new Error("Customer not selected"));
              return;
            }

            // Show loading indicator
            sap.ui.core.BusyIndicator.show(0);

            // Small delay to allow UI to update
            setTimeout(
              function () {
                try {
                  var oModel = that.getView().getModel();
                  var oTable = that.byId("lineItemsList");
                  var idMusteri = that.selectionModel.oData.Kunnr;

                  var oModel2 = oTable.getModel("SiparisList");
                  if (!oModel2) {
                    sap.ui.core.BusyIndicator.hide();
                    reject(new Error("SiparisList model not found"));
                    return;
                  }

                  var aData = oModel2.getData();
                  if (!aData || !aData.results || aData.results.length === 0) {
                    sap.ui.core.BusyIndicator.hide();
                    sap.m.MessageBox.information("Sipariş listesi boş.", {
                      title: "Bilgi",
                    });
                    resolve();
                    return;
                  }

                  // Build order items with filter and map
                  var siparisItem = aData.results
                    .filter(function (item) {
                      return item.Menge > 0;
                    })
                    .map(function (item) {
                      return {
                        idMusteri: idMusteri,
                        Matnr: item.Matnr.toString(),
                        Menge: parseFloat(item.Menge).toFixed(2),
                        Meins: item.Meins,
                        SiparisTutar: "1",
                        Kdv: "0",
                      };
                    });

                  if (siparisItem.length === 0) {
                    sap.ui.core.BusyIndicator.hide();
                    sap.m.MessageBox.information(
                      "Sipariş verilecek ürün bulunmuyor.",
                      { title: "Bilgi" },
                    );
                    resolve();
                    return;
                  }

                  var begda = that.getView().byId("idDate1").getValue();
                  // No conversion needed - backend expects dd-MM-yyyy format
                  var data = {
                    idMusteri: idMusteri,
                    musteriToSiparis: siparisItem,
                    ToplamSiparis: "0",
                    ToplamKdv: "0",
                    ToplamSiparisKdv: "0",
                    SevkDate: begda,
                  };

                  var selectionModel = that.getModel("selectionModel");

                  oModel.create("/MusteriSet", data, {
                    success: function (oData, oResponse) {
                      try {
                        // Update selection model
                        if (selectionModel) {
                          selectionModel.setProperty(
                            "/ToplamSiparis",
                            oData.ToplamSiparis,
                          );
                          selectionModel.setProperty("/Kdv", oData.ToplamKdv);
                          selectionModel.setProperty(
                            "/ToplamSiparisKdv",
                            oData.ToplamSiparisKdv,
                          );
                        }

                        // OPTIMIZATION: Create Map for O(1) lookup instead of nested loops
                        var priceMap = {};
                        if (
                          oData.musteriToSiparis &&
                          oData.musteriToSiparis.results
                        ) {
                          oData.musteriToSiparis.results.forEach(
                            function (item) {
                              if (item.Menge > 0) {
                                priceMap[item.Matnr] = item.SiparisTutar;
                              }
                            },
                          );
                        }

                        // Update prices using Map - O(n) instead of O(n²)
                        var oModel3 = oTable.getModel("SiparisList");
                        var aData2 = oModel3.getData();
                        if (aData2 && aData2.results) {
                          aData2.results.forEach(function (item) {
                            if (priceMap[item.Matnr]) {
                              item.SiparisTutar = priceMap[item.Matnr];
                            }
                          });
                        }

                        // Build popup data with filter and map
                        var resultsPopup = aData2.results
                          .filter(function (item) {
                            return item.SiparisTutar > 0;
                          })
                          .map(function (item) {
                            return {
                              Maktx: item.Maktx,
                              Matnr: item.Matnr,
                              Menge: item.Menge,
                              Meins: item.Meins,
                              SiparisTutar: item.SiparisTutar,
                              Currency: "TRY",
                            };
                          });

                        var jsonData = new sap.ui.model.json.JSONModel();
                        jsonData.setData({ results: resultsPopup });
                        that.getView().setModel(jsonData, "OzetPopupList");

                        sap.ui.core.BusyIndicator.hide();
                        resolve(oData);
                      } catch (err) {
                        sap.ui.core.BusyIndicator.hide();
                        sap.m.MessageBox.error(
                          "Sonuç işlenirken hata oluştu: " + err.message,
                          { title: "HATA" },
                        );
                        reject(err);
                      }
                    },
                    error: function (err) {
                      sap.ui.core.BusyIndicator.hide();
                      try {
                        var errorMessage = "Bilinmeyen hata";
                        if (err.responseText) {
                          var errorObj = JSON.parse(err.responseText);
                          if (
                            errorObj.error &&
                            errorObj.error.innererror &&
                            errorObj.error.innererror.errordetails &&
                            errorObj.error.innererror.errordetails.length > 0
                          ) {
                            errorMessage =
                              errorObj.error.innererror.errordetails[0].message;
                          } else if (errorObj.error && errorObj.error.message) {
                            errorMessage =
                              errorObj.error.message.value ||
                              errorObj.error.message;
                          }
                        }
                        sap.m.MessageBox.error(errorMessage, {
                          title: "HATA",
                          contentWidth: "100px",
                        });
                      } catch (parseErr) {
                        sap.m.MessageBox.error(
                          "Fiyat hesaplanırken hata oluştu.",
                          { title: "HATA" },
                        );
                      }
                      reject(err);
                    },
                  });
                } catch (err) {
                  sap.ui.core.BusyIndicator.hide();
                  sap.m.MessageBox.error(
                    "İşlem sırasında hata: " + err.message,
                    { title: "HATA" },
                  );
                  reject(err);
                }
              }.bind(this),
              100,
            ); // Reduced from 300ms to 100ms
          }.bind(this),
        );
      },
      doSimulation: function () {
        // Reuse dialog instance instead of creating new one each time
        if (!this._busyDialogSim) {
          this._busyDialogSim = new sap.m.BusyDialog({
            text: "Fiyat Hesaplanıyor...",
          });
        }

        this._busyDialogSim.open();

        jQuery.sap.delayedCall(2000, this, function () {
          var that = this;

          var oModel = that.getView().getModel();
          var oTable = that.byId("lineItemsList");

          var idMusteri = that.selectionModel.oData.Kunnr;

          var oModel2 = oTable.getModel("SiparisList");
          var aData = oModel2.getData();

          var siparisItem = [];
          var data = {};

          for (var i = 0; i < aData.results.length; i++) {
            if (aData.results[i].Menge > 0) {
              var material = aData.results[i].Matnr;
              var adet = parseFloat(aData.results[i].Menge).toFixed(2);
              var birim = aData.results[i].Meins;

              var siparisResult = {};
              siparisResult.idMusteri = idMusteri;
              siparisResult.Matnr = material.toString();
              siparisResult.Menge = adet;
              siparisResult.Meins = birim;
              siparisResult.SiparisTutar = "1";
              siparisResult.Kdv = "0";

              siparisItem.push(siparisResult);
            }
          }

          data.idMusteri = idMusteri;
          data.musteriToSiparis = siparisItem;
          data.ToplamSiparis = "0";
          data.ToplamKdv = "0";
          data.ToplamSiparisKdv = "0";
          var begda = this.getView().byId("idDate1").getValue();
          // No conversion needed - backend expects dd-MM-yyyy format
          data.SevkDate = begda;

          var a = that.getModel("selectionModel");
          oModel.create("/MusteriSet", data, {
            success: function (oData, oResponse) {
              a.setProperty("/ToplamSiparis", oData.ToplamSiparis);
              a.setProperty("/Kdv", oData.ToplamKdv);
              a.setProperty("/ToplamSiparisKdv", oData.ToplamSiparisKdv);
              var oTableRefresh = that.byId("lineItemsList");

              var oModel3 = oTableRefresh.getModel("SiparisList");
              var aData2 = oModel3.getData();

              for (var y = 0; y < oData.musteriToSiparis.results.length; y++) {
                var material2 = oData.musteriToSiparis.results[y].Matnr;
                var mengeout = oData.musteriToSiparis.results[y].Menge;

                if (mengeout > 0) {
                  for (var i = 0; i < aData2.results.length; i++) {
                    var material = aData2.results[i].Matnr;
                    if (material == material2) {
                      var siptutar =
                        oData.musteriToSiparis.results[y].SiparisTutar;

                      aData2.results[i].SiparisTutar = siptutar;

                      break;
                    }
                  }
                }
              }
              var jsonData = new sap.ui.model.json.JSONModel();
              jsonData.setData(aData2);
              that.getView().setModel(jsonData, "SiparisList");

              sap.ui.core.BusyIndicator.hide(0);

              that.onKaydet();
            },
            error: function (err) {
              var errorObj1 = JSON.parse(err.responseText);
              sap.m.MessageBox.error(
                errorObj1.error.innererror.errordetails[0].message,
                {
                  title: "HATA",
                  //id: "messageBoxId2",
                  contentWidth: "100px",
                },
              );
              sap.ui.core.BusyIndicator.hide(0);
            },
          });
          // jQuery.sap.delayedCall(2000, this, function () {
          this._busyDialogSim.close();
          // });

          sap.ui.core.BusyIndicator.hide(0);
        });
      },
      onChange: function (event) {
        var idx = 0;
        if (this.selectionModel.oData.OPVisible == true) {
          idx = 8;
        } else {
          idx = 7;
        }
        var idMenge = parseFloat(
          event.getSource().getParent().getCells()[idx].getValue(),
        );

        var oTable = this.byId("lineItemsList");

        var sPath =
          event.getSource().mBindingInfos.value.binding.oContext.sPath;
        var oModel = oTable.getModel("SiparisList");

        oModel.setProperty(sPath + "/Menge", idMenge);
        sap.ui.core.BusyIndicator.hide(0);
      },
      openKisiNot: function (e) {
        var t = this.getModel("selectionModel");
        if (!this._valueHelpDialogKisiNot) {
          this._valueHelpDialogKisiNot = sap.ui.xmlfragment(
            "zfiotelselkokpit.fragment.KisiNot",
            this,
          );
          this.getView().addDependent(this._valueHelpDialogKisiNot);
        }
        var a = [];
        this._valueHelpDialogKisiNot.open();
      },
      saveKisiNot: function () {
        var l = this.getModel("selectionModel");

        var that = this;
        var oModel = this.getView().getModel();
        var data = {};

        var idMusteri = this.getView().byId("_idMusteri").getValue();
        var not = sap.ui.getCore().byId("idKisiNotTextArea").getValue();

        data.Query = this.selectionModel.oData.Query;
        data.KisiNot = not;

        oModel.create("/VisitingSet", data, {
          success: function (oData, oResponse) {
            var p = that.byId("_IDGenList2").getBinding("items");
            var n = [];
            n.push(
              new sap.ui.model.Filter(
                "idMusteri",
                sap.ui.model.FilterOperator.EQ,
                idMusteri,
              ),
            );
            p.filter(new sap.ui.model.Filter(n, true));
            p.refresh();

            sap.ui.core.BusyIndicator.hide(0);
            sap.m.MessageToast.show("Başarıyla tamamlandı!");
            that._valueHelpDialogKisiNot.close();
          },
          error: function (err) {
            var errorObj1 = JSON.parse(err.responseText);
            sap.m.MessageBox.error(
              errorObj1.error.innererror.errordetails[0].message,
              {
                title: "HATA",
                // id: "messageBoxId2",
                contentWidth: "100px",
              },
            );
          },
        });
      },
      closeKisiNot: function () {
        this._valueHelpDialogKisiNot.close();
      },

      openVisiting: function (e) {
        var t = this.getModel("selectionModel");
        if (!this._valueHelpDialogVisiting) {
          this._valueHelpDialogVisiting = sap.ui.xmlfragment(
            "zfiotelselkokpit.fragment.Visiting",
            this,
          );
          this.getView().addDependent(this._valueHelpDialogVisiting);
        }
        var a = [];
        this._valueHelpDialogVisiting.open();
      },

      closeVisiting: function () {
        this._valueHelpDialogVisiting.close();
      },
      clearVisiting: function () {
        sap.ui.getCore().byId("VHId7").setValue("00:00:00");
        sap.ui.getCore().byId("VHId8").setValue("00:00:00");
        sap.ui.getCore().byId("VHId9").setValue("00:00:00");
        sap.ui.getCore().byId("VHId10").setValue("00:00:00");
        sap.ui.getCore().byId("VHId13").setValue("00:00:00");
        sap.ui.getCore().byId("VHId14").setValue("00:00:00");
        sap.ui.getCore().byId("VHId15").setValue("00:00:00");
        sap.ui.getCore().byId("VHId16").setValue("00:00:00");
        sap.ui.getCore().byId("VHId19").setValue("00:00:00");
        sap.ui.getCore().byId("VHId20").setValue("00:00:00");
        sap.ui.getCore().byId("VHId32").setValue("00:00:00");
        sap.ui.getCore().byId("VHId33").setValue("00:00:00");
        sap.ui.getCore().byId("VHId22").setValue("00:00:00");
        sap.ui.getCore().byId("VHId23").setValue("00:00:00");
        sap.ui.getCore().byId("VHId35").setValue("00:00:00");
        sap.ui.getCore().byId("VHId36").setValue("00:00:00");
        sap.ui.getCore().byId("VHId25").setValue("00:00:00");
        sap.ui.getCore().byId("VHId26").setValue("00:00:00");
        sap.ui.getCore().byId("VHId38").setValue("00:00:00");
        sap.ui.getCore().byId("VHId39").setValue("00:00:00");
        sap.ui.getCore().byId("VHId28").setValue("00:00:00");
        sap.ui.getCore().byId("VHId29").setValue("00:00:00");
        sap.ui.getCore().byId("VHId41").setValue("00:00:00");
        sap.ui.getCore().byId("VHId42").setValue("00:00:00");
      },
      saveVisiting: function () {
        var l = this.getModel("selectionModel");

        var that = this;
        var oModel = this.getView().getModel();
        var data = {};

        var idMusteri = this.getView().byId("_idMusteri").getValue();
        var ad = sap.ui.getCore().byId("VHId2").getValue();
        var mail = sap.ui.getCore().byId("VHId4").getValue();
        var telefon = sap.ui.getCore().byId("VHId6").getValue();

        // Yeni tasarım: doğrulama iletişim tercihine göre
        var tercih = l.getProperty("/VHTercih") || "T";
        var sHata = this._validateKisi(ad, mail, telefon, tercih);

        if (sHata) {
          sap.m.MessageToast.show(sHata);
          sap.ui.core.BusyIndicator.hide(0);
        } else {
          data.Query = this.selectionModel.oData.Query;
          data.Name = ad;
          data.Email = mail;
          data.Telefon = telefon;
          data.Tercih = tercih;

          // visiting hours -start-
          data.MOAB1 = sap.ui.getCore().byId("VHId7").getValue();
          data.MOBI1 = sap.ui.getCore().byId("VHId8").getValue();
          data.MOAB2 = sap.ui.getCore().byId("VHId9").getValue();
          data.MOBI2 = sap.ui.getCore().byId("VHId10").getValue();

          data.DIAB1 = sap.ui.getCore().byId("VHId13").getValue();
          data.DIBI1 = sap.ui.getCore().byId("VHId14").getValue();
          data.DIAB2 = sap.ui.getCore().byId("VHId15").getValue();
          data.DIBI2 = sap.ui.getCore().byId("VHId16").getValue();

          data.MIAB1 = sap.ui.getCore().byId("VHId19").getValue();
          data.MIBI1 = sap.ui.getCore().byId("VHId20").getValue();
          data.MIAB2 = sap.ui.getCore().byId("VHId32").getValue();
          data.MIBI2 = sap.ui.getCore().byId("VHId33").getValue();

          data.DOAB1 = sap.ui.getCore().byId("VHId22").getValue();
          data.DOBI1 = sap.ui.getCore().byId("VHId23").getValue();
          data.DOAB2 = sap.ui.getCore().byId("VHId35").getValue();
          data.DOBI2 = sap.ui.getCore().byId("VHId36").getValue();

          data.FRAB1 = sap.ui.getCore().byId("VHId25").getValue();
          data.FRBI1 = sap.ui.getCore().byId("VHId26").getValue();
          data.FRAB2 = sap.ui.getCore().byId("VHId38").getValue();
          data.FRBI2 = sap.ui.getCore().byId("VHId39").getValue();

          data.SAAB1 = sap.ui.getCore().byId("VHId28").getValue();
          data.SABI1 = sap.ui.getCore().byId("VHId29").getValue();
          data.SAAB2 = sap.ui.getCore().byId("VHId41").getValue();
          data.SABI2 = sap.ui.getCore().byId("VHId42").getValue();
          // visiting hours - end -

          oModel.create("/VisitingSet", data, {
            success: function (oData, oResponse) {
              var p = that.byId("_IDGenList2").getBinding("items");
              var n = [];
              n.push(
                new sap.ui.model.Filter(
                  "idMusteri",
                  sap.ui.model.FilterOperator.EQ,
                  idMusteri,
                ),
              );
              p.filter(new sap.ui.model.Filter(n, true));
              p.refresh();

              sap.ui.core.BusyIndicator.hide(0);
              sap.m.MessageToast.show("Başarıyla tamamlandı!");
              that._valueHelpDialogVisiting.close();
            },
            error: function (err) {
              sap.m.MessageBox.error(that._getErrorMessage(err), {
                title: "HATA",
                contentWidth: "100px",
              });
            },
          });
        }
      },
      openPayment: function (e) {
        var t = this.getModel("selectionModel");
        if (!this._valueHelpDialogPayment) {
          this._valueHelpDialogPayment = sap.ui.xmlfragment(
            "zfiotelselkokpit.fragment.Payment",
            this,
          );
          this.getView().addDependent(this._valueHelpDialogPayment);
        }
        var a = [];
        this._valueHelpDialogPayment.open();
      },

      closePayment: function () {
        this._valueHelpDialogPayment.close();
      },

      openKisiEkle: function (e) {
        var t = this.getModel("selectionModel");
        if (!this._valueHelpDialogKisi) {
          this._valueHelpDialogKisi = sap.ui.xmlfragment(
            "zfiotelselkokpit.fragment.Kisi",
            this,
          );
          this.getView().addDependent(this._valueHelpDialogKisi);
        }
        var a = [];
        this._valueHelpDialogKisi.open();
      },

      closeKisiEkle: function () {
        this._valueHelpDialogKisi.close();
      },

      /**
       * Kişi Ekle dialogu her açılışta boş form ile gelsin: kapanınca
       * yalnızca bu dialog yok edilir (eskiden onExit çağrılıyordu ve
       * SiparisList vb. modelleri de siliyordu).
       */
      onKisiDialogAfterClose: function () {
        if (this._valueHelpDialogKisi) {
          this._valueHelpDialogKisi.destroy();
          this._valueHelpDialogKisi = null;
        }
      },

      onKisiSil: function (oEvent) {
        var oList = oEvent.getSource(),
          oItem = oEvent.getParameter("listItem"),
          sPath = oItem.getBindingContext().getPath();

        var that = this;
        sap.m.MessageBox.confirm("Kişi silinecek, emin misiniz?", {
          title: "Bilgilendirme",
          actions: [sap.m.MessageBox.Action.YES, sap.m.MessageBox.Action.NO],
          styleClass: "messageBoxError",
          onClose: function (e) {
            if (e === sap.m.MessageBox.Action.YES) {
              var oModel = that.getView().getModel();
              // after deletion put the focus back to the list
              oList.attachEventOnce("updateFinished", oList.focus, oList);
              // send a delete request to the odata service
              oModel.remove(sPath);

              sap.ui.core.BusyIndicator.hide(0);
              sap.m.MessageToast.show("Kişi Silindi");
            }
          },
        });
      },

      onSendPayment: function () {
        var dialog = new sap.m.BusyDialog({
          text: "Gönderiliyor...",
        });

        dialog.open();

        var that = this;
        var oModel = this.getView().getModel();
        var data = {};

        var idMusteri = this.getView().byId("_idMusteri").getValue();
        var mail = sap.ui.getCore().byId("_idInputMail").getValue();
        var telefon = sap.ui.getCore().byId("_idInputSMS").getValue();
        var mailregex = /^\w+[\w-+\.]*\@\w+([-\.]\w+)*\.[a-zA-Z]{2,}$/;

        var e = sap.ui.getCore().byId("rbG");
        var t = e.getSelectedButton().getId();
        if (t === "idRB1") {
          if (telefon == "") {
            i = "Telefon giriniz";
            sap.m.MessageToast.show(i);
            sap.ui.core.BusyIndicator.hide(0);
          } else if (telefon.length < 10) {
            alert("Geçerli Numara Giriniz!");
            return false;
          } else {
            data.Type = "S";
          }
        } else if (t === "idRB2") {
          if (!mailregex.test(mail)) {
            alert(mail + " Geçerli bir mail adresi değil!");
          } else {
            data.Type = "M";
          }
        }

        var e2 = sap.ui.getCore().byId("rbG2");
        var t2 = e2.getSelectedButton().getId();
        if (t2 === "idRB3") {
          data.Tutar = sap.ui.getCore().byId("_idBakiye1").getValue();
        } else if (t2 === "idRB4") {
          data.Tutar = sap.ui.getCore().byId("_idBakiye2").getValue();
        } else if (t2 === "idRB5") {
          data.Tutar = sap.ui.getCore().byId("_idBakiye3").getValue();
        }

        data.Email = mail;
        data.Telefon = telefon;
        data.idMusteri = idMusteri;

        oModel.create("/OdemeSet", data, {
          success: function (oData, oResponse) {
            sap.ui.core.BusyIndicator.hide(0);
            sap.m.MessageToast.show("Link Gönderildi!");
            that._valueHelpDialogPayment.close();
            sap.ui.getCore().byId("_idBakiye3").setValue("0.00");
            dialog.close();
          },
          error: function (err) {
            dialog.close();
            var errorObj1 = JSON.parse(err.responseText);
            sap.m.MessageBox.error(
              errorObj1.error.innererror.errordetails[0].message,
              {
                title: "HATA",
                // id: "messageBoxId2",
                contentWidth: "100px",
              },
            );
          },
        });
      },

      onKisiEkle: function () {
        var that = this;
        var oModel = this.getView().getModel();
        var data = {};

        var idMusteri = this.getView().byId("_idMusteri").getValue();
        var ad = sap.ui.getCore().byId("idAd").getValue();
        var mail = sap.ui.getCore().byId("idMail").getValue();
        var telefon = sap.ui.getCore().byId("idTelefon").getValue();
        var not = sap.ui.getCore().byId("idKisiNot").getValue();
        // Yeni tasarım: iletişim tercihi ve tercihe göre doğrulama
        var oTercih = sap.ui.getCore().byId("idKisiTercih");
        var tercih = (oTercih && oTercih.getSelectedKey()) || "T";
        var sHata = this._validateKisi(ad, mail, telefon, tercih);

        if (sHata) {
          sap.m.MessageToast.show(sHata);
          sap.ui.core.BusyIndicator.hide(0);
        } else {
          data.idMusteri = idMusteri;
          data.Name = ad;
          data.Email = mail;
          data.Telefon = telefon;
          data.KisiNot = not;
          data.Type = "I";
          data.Tercih = tercih;

          oModel.create("/IletisimSet", data, {
            success: function (oData, oResponse) {
              var p = that.byId("_IDGenList2").getBinding("items");
              var n = [];
              n.push(
                new sap.ui.model.Filter(
                  "idMusteri",
                  sap.ui.model.FilterOperator.EQ,
                  idMusteri,
                ),
              );
              p.filter(new sap.ui.model.Filter(n, true));
              p.refresh();

              sap.ui.core.BusyIndicator.hide(0);
              sap.m.MessageToast.show("Kişi Eklendi");
              that._valueHelpDialogKisi.close();
            },
            error: function (err) {
              sap.m.MessageBox.error(that._getErrorMessage(err), {
                title: "HATA",
                contentWidth: "100px",
              });
            },
          });

          sap.ui.getCore().byId("idAd").setValue("");
          sap.ui.getCore().byId("idMail").setValue("");
          sap.ui.getCore().byId("idTelefon").setValue("");
          sap.ui.getCore().byId("idKisiNot").setValue("");
          oTercih && oTercih.setSelectedKey("T");
        }
      },

      onSendNote: function () {
        var that = this;
        var data = {};

        var idMusteri = this.getView().byId("_idMusteri").getValue();
        var not = this.byId("_IDGenFeedInput1").getValue();
        data.idMusteri = idMusteri;
        data.Not = not;
        // data.Ad = ad;
        data.Ad = this.getView().byId("_idCBoxPerson").getValue();

        sap.m.MessageBox.confirm("Mail gönderilecek, emin misiniz?", {
          title: "Bilgilendirme",
          actions: [sap.m.MessageBox.Action.YES, sap.m.MessageBox.Action.NO],
          styleClass: "messageBoxError",
          onClose: function (e) {
            if (e === sap.m.MessageBox.Action.YES) {
              var oModel = that.getView().getModel();
              oModel.create("/NotMailSet", data, {
                success: function (oData, oResponse) {
                  sap.m.MessageBox.information(oResponse.data.Mesaj, {
                    title: "Bilgilendirme",
                    // id: "messageBoxId2",
                    contentWidth: "100px",
                  });

                  sap.ui.core.BusyIndicator.hide(0);
                },
                error: function (err) {},
              });
            }
          },
        });

        this.byId("_IDGenFeedInput1").setValue("");
        this.getView().byId("_idCBoxPerson").setValue("");
      },

      onSelectRadio: function () {
        var e = sap.ui.getCore().byId("rbG");
        var t = e.getSelectedButton().getId();
        if (t === "idRB1") {
          sap.ui.getCore().byId("_idLblSMS").setVisible(true);
          sap.ui.getCore().byId("_idInputSMS").setVisible(true);
          sap.ui.getCore().byId("_idLblMail").setVisible(false);
          sap.ui.getCore().byId("_idInputMail").setVisible(false);
        } else if (t === "idRB2") {
          sap.ui.getCore().byId("_idLblSMS").setVisible(false);
          sap.ui.getCore().byId("_idInputSMS").setVisible(false);
          sap.ui.getCore().byId("_idLblMail").setVisible(true);
          sap.ui.getCore().byId("_idInputMail").setVisible(true);
        }
      },
      onSelectRadio2: function () {
        var e = sap.ui.getCore().byId("rbG2");
        var t = e.getSelectedButton().getId();
        if (t === "idRB3") {
          sap.ui.getCore().byId("_idBakiye1").setVisible(true);
          sap.ui.getCore().byId("_idBakiye2").setVisible(false);
          sap.ui.getCore().byId("_idBakiye3").setVisible(false);
        } else if (t === "idRB4") {
          sap.ui.getCore().byId("_idBakiye1").setVisible(false);
          sap.ui.getCore().byId("_idBakiye2").setVisible(true);
          sap.ui.getCore().byId("_idBakiye3").setVisible(false);
        } else if (t === "idRB5") {
          sap.ui.getCore().byId("_idBakiye1").setVisible(false);
          sap.ui.getCore().byId("_idBakiye2").setVisible(false);
          sap.ui.getCore().byId("_idBakiye3").setVisible(true);
        }
      },

      onSelectRadioMain: function () {
        var e = sap.ui.getCore().byId(this.createId("rbGMain"));
        var t = e.getSelectedButton().getText();
        var l = this.getModel("selectionModel");
        if (t === "Temsilci") {
          l.setProperty("/SicilVisible", true);
          l.setProperty("/MusteriVisible", false);
        } else if (t === "Müşteri") {
          l.setProperty("/SicilVisible", false);
          l.setProperty("/MusteriVisible", true);
        }
      },

      onHelpRequestedSicil: function (e) {
        var t = this.getModel("selectionModel");
        if (!this._valueHelpDialogSicil) {
          this._valueHelpDialogSicil = sap.ui.xmlfragment(
            "zfiotelselkokpit.fragment.Sicil",
            this,
          );
          this.getView().addDependent(this._valueHelpDialogSicil);
        }
        var a = [];
        this._valueHelpDialogSicil.getBinding("items").filter(a);
        this._valueHelpDialogSicil.open();
      },
      onValueHelpSearchSicil: function (e) {
        var t = this.getModel("selectionModel");
        var a = e.getParameter("value");
        var i = [];
        i.push(
          new sap.ui.model.Filter(
            "Search",
            sap.ui.model.FilterOperator.Contains,
            a,
          ),
        );
        e.getSource().getBinding("items").filter(i);
      },
      onValueHelpCloseSicil: function (e) {
        var button = sap.ui.getCore().byId(this.createId("idRBMus")); //find the button

        var t = e.getParameter("selectedItem"),
          a = this.getModel("selectionModel");
        var sicil = t.getBindingContext().getProperty("idTemsilci");
        var newSicil = sicil.replace(/^0+/, "");
        if (t) {
          a.setProperty("/SicilVisible", false);
          a.setProperty("/MusteriVisible", true);
          a.setProperty("/SicilId", newSicil);
          a.setProperty(
            "/SicilAd",
            t.getBindingContext().getProperty("TemsilciAdi"),
          );
          a.setProperty(
            "/SicilName2",
            t.getBindingContext().getProperty("Name2") || "",
          );
          a.setProperty("/Kunnr", "");
          a.setProperty("/Name", "");
          sap.ui
            .getCore()
            .byId(this.createId("rbGMain"))
            .setSelectedButton(button);
        }
        e.getSource().getBinding("items").filter([]);
      },

      onHelpRequestedCustomer: function (e) {
        // if (this.selectionModel.oData.OPVisible == true) {
        // this.onHelpRequestedKunnr(e);
        // } else {
        this.onHelpRequestedMusteri(e);
        // }
      },

      /////erbag versiyon//////
      onHelpRequestedKunnr: function (e) {
        var t = this.getModel("selectionModel");
        if (!this._valueHelpDialogKunnr) {
          this._valueHelpDialogKunnr = sap.ui.xmlfragment(
            "zfiotelselkokpit.fragment.Kunnr",
            this,
          );
          this.getView().addDependent(this._valueHelpDialogKunnr);
        }
        var a = [];
        // buraya SİCİL NO eklenecek
        var idTemsilci = this.getView().byId("_idTemsilci").getValue();
        a.push(
          new sap.ui.model.Filter(
            "idTemsilci",
            sap.ui.model.FilterOperator.EQ,
            idTemsilci,
          ),
        );
        this._valueHelpDialogKunnr.getBinding("items").filter(a);
        this._valueHelpDialogKunnr.open();
      },
      onValueHelpSearchKunnr: function (e) {
        var t = this.getModel("selectionModel");
        var a = e.getParameter("value");
        var i = [];

        if (this.selectionModel.oData.OPVisible == true) {
          var idTemsilci = this.getView().byId("_idTemsilci").getValue();
        }

        i.push(
          new sap.ui.model.Filter(
            "Name",
            sap.ui.model.FilterOperator.Contains,
            a,
          ),
        );
        i.push(
          new sap.ui.model.Filter(
            "idTemsilci",
            sap.ui.model.FilterOperator.EQ,
            idTemsilci,
          ),
        );
        e.getSource().getBinding("items").filter(i);
      },
      onValueHelpCloseKunnr: function (e) {
        var t = e.getParameter("selectedItem"),
          a = this.getModel("selectionModel");
        var kunnr = t.getBindingContext().getProperty("idMusteri");
        var newKunnr = kunnr.replace(/^0+/, "");
        var sicil = t.getBindingContext().getProperty("idTemsilci");
        var newSicil = sicil.replace(/^0+/, "");
        if (t) {
          a.setProperty("/AgEnabled", true);
          a.setProperty("/Kunnr", newKunnr);
          a.setProperty("/Name", t.getBindingContext().getProperty("Name"));
          a.setProperty("/SicilId", newSicil);
          a.setProperty(
            "/SicilAd",
            t.getBindingContext().getProperty("TemsilciAdi"),
          );
        }
        e.getSource().getBinding("items").filter([]);
      },
      /////erbag versiyon//////

      /////nilda versiyon//////
      onHelpRequestedMusteri: function (e) {
        var t = this.getModel("selectionModel");
        if (!this._valueHelpDialogKunnr) {
          this._valueHelpDialogKunnr = sap.ui.xmlfragment(
            "zfiotelselkokpit.fragment.Musteri",
            this,
          );
          this.getView().addDependent(this._valueHelpDialogKunnr);
        }
        var a = [];
        var idTemsilci = this.getView().byId("_idTemsilci").getValue();
        a.push(
          new sap.ui.model.Filter(
            "idTemsilci",
            sap.ui.model.FilterOperator.EQ,
            idTemsilci,
          ),
        );
        sap.ui.getCore().byId("idMusteriList").getBinding("items").filter(a);

        // this._valueHelpDialogKunnr.getBinding("items").filter(a);
        this._valueHelpDialogKunnr.open();
      },

      onValueHelpSearchMusteri: function (e) {
        var t = this.getModel("selectionModel");
        var a = sap.ui.getCore().byId("_IDGenSearchField1").getValue();

        /// muratd
        var rbG = sap.ui.getCore().byId("idMusterirbG");
        var rbS = rbG.getSelectedButton().getId();
        if (rbS === "idMusteriRB1") {
          var idTemsilci = this.getView().byId("_idTemsilci").getValue();
        } else {
          // if(a=="")
          //   {
          //     var error = "X";
          //     l.error("Tüm müşterilerde boş arama yapamazsınız!");

          //   }
          idTemsilci = "";
        }

        //   if(error != "X")
        //  {
        var i = [];
        i.push(
          new sap.ui.model.Filter(
            "Name",
            sap.ui.model.FilterOperator.Contains,
            a,
          ),
        );
        i.push(
          new sap.ui.model.Filter(
            "idTemsilci",
            sap.ui.model.FilterOperator.EQ,
            idTemsilci,
          ),
        );
        // e.getSource().getBinding("items").filter(i);
        var musteriList = sap.ui
          .getCore()
          .byId("idMusteriList")
          .getBinding("items");
        musteriList.filter(new sap.ui.model.Filter(i, true));
        // }
      },
      onValueHelpCloseMusteri: function (e) {
        sap.ui.getCore().byId("_IDGenSearchField1").setValue("");
        var button = sap.ui.getCore().byId("idMusteriRB1"); //find the button
        sap.ui.getCore().byId("idMusterirbG").setSelectedButton(button);
        this._valueHelpDialogKunnr.close();
      },

      onValueHelpSelectionMusteri: function (e) {
        var a = this.getModel("selectionModel");

        var oList = sap.ui.getCore().byId("idMusteriList"),
          oBinding = oList.getBinding("items");
        var items = oList.getSelectedItems();
        for (var i = 0; i < items.length; i++) {
          var item = items[i];
          var context = item.getBindingContext();
          var obj = context.getProperty(null, context);

          var kunnr = obj.idMusteri,
            newKunnr = kunnr.replace(/^0+/, ""),
            sicil = obj.idTemsilci,
            newSicil = sicil.replace(/^0+/, "");

          a.setProperty("/AgEnabled", true);
          a.setProperty("/Kunnr", newKunnr);
          a.setProperty("/Name", obj.Name);
          a.setProperty("/SicilId", newSicil);
          a.setProperty("/SicilAd", obj.TemsilciAdi);
        }
        // e.getSource().getBinding("items").filter([]);
        sap.ui.getCore().byId("idMusteriList").getBinding("items").filter([]);
        sap.ui.getCore().byId("_IDGenSearchField1").setValue("");
        var button = sap.ui.getCore().byId("idMusteriRB1"); //find the button
        sap.ui.getCore().byId("idMusterirbG").setSelectedButton(button);
        this._valueHelpDialogKunnr.close();
      },

      /////nilda versiyon//////

      onFavPress: function (oEvent) {
        var l = this.getModel("selectionModel");

        var oListItem = oEvent.getSource();
        var oBindingContext = oListItem.getBindingContext();
        var idMusteri = oBindingContext.getProperty("idMusteri");
        var Parnr = oBindingContext.getProperty("Parnr");
        var Telefon = oBindingContext.getProperty("Telefon");
        var Email = oBindingContext.getProperty("Email");
        var Name = oBindingContext.getProperty("Name");
        // Yeni tasarım: tercih ve favori durumu
        var Tercih =
          oBindingContext.getProperty("Tercih") || (Telefon ? "T" : "M");
        var bFavori = oBindingContext.getProperty("Fav") === "X";
        var sFavAksiyon = bFavori ? "Favoriden Çıkar" : "Favori";
        var sicilId =
          this._sInitialAgentId ||
          l.getProperty("/InitialAgentId") ||
          l.getProperty("/SicilName2") ||
          l.getProperty("/SicilId");

        var that = this;
        var oModel =
          this.getView().getModel() ||
          new sap.ui.model.odata.v2.ODataModel(
            "/sap/opu/odata/sap/ZFIO_TELSEL_CUST_MANAGE_SRV_01/",
            {
              useBatch: false,
              defaultCountMode: "None",
            },
          );

        l.setProperty("/VHName", Name);
        l.setProperty("/VHEmail", Email);
        l.setProperty("/VHTelefon", Telefon);
        l.setProperty("/VHTercih", Tercih);

        var data = {};
        data.idMusteri = idMusteri;
        data.Parnr = Parnr;
        // U = favori yap (diğer favori backend'de kaldırılır), R = favoriden çıkar
        data.Type = bFavori ? "R" : "U";
        var that = this;

        var SAPoData = new sap.ui.model.odata.v2.ODataModel(
          "/sap/opu/odata/sap/ZFIO_TELSEL_CUST_MANAGE_SRV_01/",
          true,
        );

        var query = idMusteri;
        query += "-";
        query += Parnr;

        SAPoData.read("/VisitingSet('" + query + "')", {
          success: function (oData, oResponse) {
            l.setProperty("/Query", oData.Query);
            l.setProperty("/MOAB1", oData.MOAB1);
            l.setProperty("/MOBI1", oData.MOBI1);
            l.setProperty("/MOAB2", oData.MOAB2);
            l.setProperty("/MOBI2", oData.MOBI2);
            l.setProperty("/DIAB1", oData.DIAB1);
            l.setProperty("/DIBI1", oData.DIBI1);
            l.setProperty("/DIAB2", oData.DIAB2);
            l.setProperty("/DIBI2", oData.DIBI2);
            l.setProperty("/MIAB1", oData.MIAB1);
            l.setProperty("/MIBI1", oData.MIBI1);
            l.setProperty("/MIAB2", oData.MIAB2);
            l.setProperty("/MIBI2", oData.MIBI2);
            l.setProperty("/DOAB1", oData.DOAB1);
            l.setProperty("/DOBI1", oData.DOBI1);
            l.setProperty("/DOAB2", oData.DOAB2);
            l.setProperty("/DOBI2", oData.DOBI2);
            l.setProperty("/FRAB1", oData.FRAB1);
            l.setProperty("/FRBI1", oData.FRBI1);
            l.setProperty("/FRAB2", oData.FRAB2);
            l.setProperty("/FRBI2", oData.FRBI2);
            l.setProperty("/SAAB1", oData.SAAB1);
            l.setProperty("/SABI1", oData.SABI1);
            l.setProperty("/SAAB2", oData.SAAB2);
            l.setProperty("/SABI2", oData.SABI2);
            l.setProperty("/KisiNot", oData.KisiNot);
            if (oData.Tercih) {
              l.setProperty("/VHTercih", oData.Tercih);
            }

            sap.ui.core.BusyIndicator.hide(0);
          },
          error: function (oError) {
            sap.ui.core.BusyIndicator.hide(0);
          },
        });

        sap.m.MessageBox.show("Lütfen işlem seçimi yapınız", {
          title: "İşlem",
          actions: ["Arama Saatleri", sFavAksiyon, "Ara", "Not", "Çıkış"],
          styleClass: "messageBoxError",
          onClose: function (e) {
            if (e === "Arama Saatleri") {
              that.openVisiting();
            } else if (e === "Not") {
              that.openKisiNot();
            } else if (e === sFavAksiyon) {
              var oModel = that.getView().getModel();
              oModel.create("/IletisimSet", data, {
                success: function (oData, oResponse) {
                  sap.ui.core.BusyIndicator.hide(0);
                  sap.m.MessageToast.show(
                    bFavori
                      ? Name + " favoriden çıkarıldı; birincil muhatap yok."
                      : Name + " favori (birincil muhatap) olarak işaretlendi.",
                  );
                  that._refreshIletisim(idMusteri);
                },
                error: function (err) {
                  sap.m.MessageBox.error(that._getErrorMessage(err));
                },
              });
            } else if (e === "Ara" && !Telefon) {
              sap.m.MessageBox.information(
                Name +
                  " için kayıtlı telefon numarası yok." +
                  (Email ? "\nİletişim tercihi: Mail – " + Email : ""),
                { title: "Arama" },
              );
            } else if (e === "Ara") {
              var phoneNumber = Telefon;
              var CustomerNo = idMusteri;

              if (1 == 2) {
                window.chrome.webview.hostObjects.sync.ctimessage.MakeCall(
                  phoneNumber,
                  CustomerNo,
                );
              } else {
                sap.ui.core.BusyIndicator.show(0);

                // OData Function Import çağrısı
                that
                  .getView()
                  .getModel()
                  .callFunction("/TriggerCall", {
                    method: "POST",
                    urlParameters: {
                      AgentNumber: sicilId,
                      Destination: phoneNumber,
                      CustomerNo: CustomerNo,
                    },
                    success: function (oData, response) {
                      sap.ui.core.BusyIndicator.hide(0);
                      sap.m.MessageToast.show("Arama başarıyla başlatıldı.");
                      // Gerekirse çağrı sonrası diğer state güncellemelerinizi buraya ekleyebilirsiniz
                    },
                    error: function (oError) {
                      sap.ui.core.BusyIndicator.hide(0);

                      // Backend'den (RAISE EXCEPTION ile) fırlattığımız mesajı yakalama
                      var sMsg = "Arama tetiklenirken bir hata oluştu.";
                      try {
                        var oErrorResponse = JSON.parse(oError.responseText);
                        sMsg = oErrorResponse.error.message.value;
                      } catch (err) {
                        // JSON parse edilemezse default mesaj kalır
                      }

                      sap.m.MessageBox.error(sMsg);
                    },
                  });
              }
            } else {
            }
          },
        });

        sap.ui.core.BusyIndicator.hide(0);
      },

      /* ================================================================
       * Yeni tasarım: iletişim tercihi, favori, müşteri notları,
       * ürün not baloncukları, kampanya tablosu, mail alıcısı
       * ================================================================ */

      _getErrorMessage: function (oError) {
        try {
          var o = JSON.parse(oError.responseText).error;
          if (
            o.innererror &&
            o.innererror.errordetails &&
            o.innererror.errordetails.length > 0 &&
            o.innererror.errordetails[0].message
          ) {
            return o.innererror.errordetails[0].message;
          }
          return o.message.value;
        } catch (e) {
          return (oError && oError.message) || "Beklenmeyen bir hata oluştu.";
        }
      },

      _getCari: function () {
        var oInput = this.getView().byId("_idMusteri");
        return (oInput && oInput.getValue()) || "";
      },

      /**
       * Kişi formu doğrulaması (Kişi Ekle ve Arama Saatleri).
       * Tercih telefon içeriyorsa 10 haneli telefon, mail içeriyorsa geçerli mail zorunlu.
       * @returns {string} hata metni, geçerliyse ""
       */
      _validateKisi: function (sAd, sMail, sTelefon, sTercih) {
        var sTelRakam = (sTelefon || "").replace(/\D/g, "");
        var sMailTrim = (sMail || "").trim();
        var bTelOk = /^\d{10}$/.test(sTelRakam);
        var bMailOk = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(sMailTrim);

        if (!sAd || !sAd.trim()) {
          return "Ad-Soyad giriniz.";
        }
        if (sTelRakam && !bTelOk) {
          return "Telefon 10 haneli olmalıdır.";
        }
        if (sMailTrim && !bMailOk) {
          return "Geçerli bir mail adresi giriniz.";
        }
        if ((sTercih === "T" || sTercih === "B") && !bTelOk) {
          return "Tercih telefon içeriyor: telefon numarası giriniz.";
        }
        if ((sTercih === "M" || sTercih === "B") && !bMailOk) {
          return "Tercih mail içeriyor: mail adresi giriniz.";
        }
        return "";
      },

      _refreshIletisim: function (sCari) {
        var oList = this.byId("_IDGenList2");
        var oBinding = oList && oList.getBinding("items");
        if (!oBinding) return;
        oBinding.filter(
          new sap.ui.model.Filter(
            [
              new sap.ui.model.Filter(
                "idMusteri",
                sap.ui.model.FilterOperator.EQ,
                sCari || this._getCari(),
              ),
            ],
            true,
          ),
        );
        oBinding.refresh();
      },

      // --- Müşteri düzeyi iletişim tercihi -----------------------------

      onCariTercihSelect: function (oEvent) {
        var iIndex = oEvent.getParameter("selectedIndex");
        this.getModel("selectionModel").setProperty(
          "/CariTercih",
          iIndex === 0 ? "M" : "T",
        );
      },

      onCariTercihKaydet: function () {
        var that = this;
        var oSelection = this.getModel("selectionModel");
        var sTercih = oSelection.getProperty("/CariTercih");
        var sCari = this._getCari();
        if (!sCari || !sTercih) {
          sap.m.MessageToast.show("İletişim tercihi seçiniz.");
          return;
        }
        sap.ui.core.BusyIndicator.show(0);
        this.getView()
          .getModel()
          .create(
            "/IletisimTercihSet",
            { idMusteri: sCari, Parnr: "", Tercih: sTercih },
            {
              success: function () {
                sap.ui.core.BusyIndicator.hide();
                oSelection.setProperty("/CariTercihKayitli", sTercih);
                sap.m.MessageToast.show(
                  "İletişim tercihi kaydedildi: " +
                    (sTercih === "M" ? "Mail" : "Telefon") +
                    ".",
                );
              },
              error: function (oError) {
                sap.ui.core.BusyIndicator.hide();
                sap.m.MessageBox.error(that._getErrorMessage(oError));
              },
            },
          );
      },

      // --- İletişim listesi / mail alıcısı -----------------------------

      onIletisimUpdateFinished: function () {
        this._applyMailAlicisi();
      },

      /**
       * Ödeme linki ve teyit mailleri için alıcı:
       * önce favori kişi, yoksa mail tercihi olan ilk kişi, o da yoksa cari mail.
       */
      _applyMailAlicisi: function () {
        var oList = this.byId("_IDGenList2");
        var oSelection = this.getModel("selectionModel");
        if (!oList || !oSelection) return;

        var aKisi = oList
          .getItems()
          .map(function (oItem) {
            var oCtx = oItem.getBindingContext();
            return oCtx ? oCtx.getObject() : null;
          })
          .filter(Boolean);

        var aMailAday = aKisi.filter(function (k) {
          return k.Email && k.Tercih !== "T";
        });
        var oMailKisi =
          aMailAday.filter(function (k) {
            return k.Fav === "X";
          })[0] || aMailAday[0];

        if (oMailKisi) {
          oSelection.setProperty("/MailPaym", oMailKisi.Email);
        } else if (oSelection.getProperty("/Email")) {
          oSelection.setProperty("/MailPaym", oSelection.getProperty("/Email"));
        }

        var aTelAday = aKisi.filter(function (k) {
          return k.Telefon && k.Tercih !== "M";
        });
        var oTelKisi =
          aTelAday.filter(function (k) {
            return k.Fav === "X";
          })[0] || aTelAday[0];
        if (oTelKisi) {
          oSelection.setProperty("/TelPaym", oTelKisi.Telefon);
        }
      },

      // --- Müşteri notları --------------------------------------------

      _loadMusteriNotlari: function (sCari) {
        var oNot = this.getView().getModel("MusteriNot");
        oNot.setData({ Turu: "00", Taslak: "", Map: {} });
        if (!sCari) return;

        this.getView()
          .getModel()
          .read("/MusteriNotSet", {
            filters: [
              new sap.ui.model.Filter(
                "idMusteri",
                sap.ui.model.FilterOperator.EQ,
                sCari,
              ),
            ],
            success: function (oData) {
              var oMap = {};
              (oData.results || []).forEach(function (n) {
                oMap[n.NotTuru] = {
                  Metin: n.Metin,
                  Aedat: n.Aedat,
                  AenamTxt: n.AenamTxt || n.Aenam,
                };
              });
              var sTuru = oNot.getProperty("/Turu") || "00";
              oNot.setProperty("/Map", oMap);
              oNot.setProperty("/Taslak", oMap[sTuru] ? oMap[sTuru].Metin : "");
            },
            error: function () {
              // Notlar okunamazsa ekran çalışmaya devam eder
            },
          });
      },

      onNotTuruChange: function () {
        var oNot = this.getView().getModel("MusteriNot");
        var oKayit = oNot.getProperty("/Map")[oNot.getProperty("/Turu")];
        oNot.setProperty("/Taslak", oKayit ? oKayit.Metin : "");
      },

      onMusteriNotKaydet: function () {
        var that = this;
        var oNot = this.getView().getModel("MusteriNot");
        var sTuru = oNot.getProperty("/Turu");
        var sMetin = oNot.getProperty("/Taslak") || "";
        var sCari = this._getCari();
        if (!sCari || !sTuru) return;

        sap.ui.core.BusyIndicator.show(0);
        this.getView()
          .getModel()
          .create(
            "/MusteriNotSet",
            { idMusteri: sCari, NotTuru: sTuru, Metin: sMetin },
            {
              success: function (oData) {
                sap.ui.core.BusyIndicator.hide();
                var oMap = Object.assign({}, oNot.getProperty("/Map"));
                if (sMetin.trim()) {
                  oMap[sTuru] = {
                    Metin: sMetin,
                    Aedat: oData.Aedat,
                    AenamTxt: oData.AenamTxt || oData.Aenam,
                  };
                } else {
                  delete oMap[sTuru];
                  oNot.setProperty("/Taslak", "");
                }
                oNot.setProperty("/Map", oMap);
                sap.m.MessageToast.show(
                  sMetin.trim() ? "Not kaydedildi." : "Not silindi.",
                );
              },
              error: function (oError) {
                sap.ui.core.BusyIndicator.hide();
                sap.m.MessageBox.error(that._getErrorMessage(oError));
              },
            },
          );
      },

      _formatTarih: function (vDate) {
        if (!vDate) return "";
        var oDate = vDate instanceof Date ? vDate : new Date(vDate);
        if (isNaN(oDate.getTime())) return "";
        return sap.ui.core.format.DateFormat.getDateInstance({
          pattern: "dd.MM.yyyy",
          UTC: true,
        }).format(oDate);
      },

      _getNotTuruText: function (sTuru) {
        var aTuru =
          this.getView().getModel("NotTuruList").getProperty("/results") || [];
        var oTuru = aTuru.filter(function (t) {
          return t.key === sTuru;
        })[0];
        return oTuru ? oTuru.text : sTuru;
      },

      formatNotBilgi: function (sTaslak, sTuru, oMap) {
        var oKayit = (oMap || {})[sTuru];
        var sKayitli = oKayit ? oKayit.Metin || "" : "";
        if ((sTaslak || "") !== sKayitli) {
          return "Kaydedilmemiş değişiklik var.";
        }
        if (oKayit) {
          return (
            "Son güncelleme: " +
            this._formatTarih(oKayit.Aedat) +
            " · " +
            (oKayit.AenamTxt || "")
          );
        }
        return "Bu başlıkta henüz not yok.";
      },

      formatNotluBasliklar: function (oMap) {
        var that = this;
        var aBaslik = Object.keys(oMap || {}).map(function (k) {
          return that._getNotTuruText(k);
        });
        return "Notlu başlıklar: " + (aBaslik.join(", ") || "—");
      },

      /**
       * Ürün Listesi baloncuğu: başlıktaki ikon '00' (Müşteri Genel),
       * ürün satırları ürünün kategorisi (UrunGrp).
       */
      formatNotTooltip: function (sTuru, oMap, sTuruTxt) {
        var oKayit = (oMap || {})[sTuru];
        var bGenel = sTuru === "00";
        if (!oKayit) {
          return bGenel ? "Müşteri Genel notu girilmemiş." : null;
        }
        return (
          (bGenel
            ? "Müşteri Genel Notu"
            : "Müşteri Notu – " + (sTuruTxt || this._getNotTuruText(sTuru))) +
          "\n" +
          oKayit.Metin +
          "\nSon güncelleme: " +
          this._formatTarih(oKayit.Aedat) +
          " · " +
          (oKayit.AenamTxt || "")
        );
      },

      /** Ürün Listesi başlığındaki ikon: Müşteri Genel ('00') notu */
      formatGenelNotTooltip: function (oMap) {
        return this.formatNotTooltip("00", oMap, "");
      },

      // --- Ürün Listesi: hızlı not hover'ı, aktif satır, miktar seçimi ---

      /** Doküman seviyesinde tek seferlik dinleyiciler; onExit'te kaldırılır. */
      _initUrunListesiEtkilesim: function () {
        var that = this;
        var $doc = jQuery(document);
        $doc.off(".telselUrun");
        $doc.on("mouseover.telselUrun", function (e) {
          that._onNotHover(e);
        });
        $doc.on("mouseout.telselUrun", function (e) {
          if (!e.relatedTarget) that._hideNotHover(); // pencereden çıkış
        });
        $doc.on("mousedown.telselUrun wheel.telselUrun", function () {
          that._hideNotHover();
        });
        $doc.on("focusin.telselUrun", function (e) {
          that._onMengeFocus(e.target, true);
        });
        $doc.on("focusout.telselUrun", function (e) {
          that._onMengeFocus(e.target, false);
        });
        // Tıklamayla odaklanınca mouseup seçimi bozmasın (Chrome/Edge)
        $doc.on("mouseup.telselUrun", function (e) {
          if (that._oMengeSecInput && that._oMengeSecInput === e.target) {
            e.preventDefault();
            that._oMengeSecInput = null;
          }
        });
      },

      /**
       * Hover hedefi: "Ürün Listesi" panel başlığı → Müşteri Genel notu,
       * ürün kodu/adı hücresi → ürün kategorisinin notu.
       */
      _getNotHoverHedef: function (oTarget) {
        var oPanel = this.byId("_IDGenPanel2");
        var oPanelDom = oPanel && oPanel.getDomRef();
        if (!oTarget || !oTarget.closest || !oPanelDom || !oPanelDom.contains(oTarget)) {
          return null;
        }
        var oMap = this.getView().getModel("MusteriNot").getProperty("/Map");

        if (!oTarget.closest(".sapMPanelContent")) {
          return { el: oPanelDom, text: this.formatGenelNotTooltip(oMap) };
        }

        var oCell = oTarget.closest("[id*='idMatnr'],[id*='idMaktx']");
        var oRowDom = oCell && oCell.closest(".sapMLIB");
        var oRow = oRowDom && sap.ui.getCore().byId(oRowDom.id);
        var oCtx = oRow && oRow.getBindingContext("SiparisList");
        if (!oCtx) return null;
        return {
          el: oCell,
          text: this.formatNotTooltip(
            oCtx.getProperty("UrunGrp"),
            oMap,
            oCtx.getProperty("UrunGrpTxt"),
          ),
        };
      },

      _onNotHover: function (oEvent) {
        var oHedef = this._getNotHoverHedef(oEvent.target);
        var oEl = oHedef && oHedef.text ? oHedef.el : null;
        if (oEl === this._oHoverEl) return;

        this._hideNotHover();
        this._oHoverEl = oEl;
        if (!oEl) return;

        var x = oEvent.clientX;
        var y = oEvent.clientY;
        this._iHoverTimer = setTimeout(
          function () {
            this._showNotHover(oHedef.text, x, y);
          }.bind(this),
          120,
        );
      },

      _showNotHover: function (sText, x, y) {
        var oDiv = this._oHoverDom;
        if (!oDiv) {
          oDiv = document.createElement("div");
          oDiv.className = "telselNotHover";
          document.body.appendChild(oDiv);
          this._oHoverDom = oDiv;
        }
        oDiv.textContent = sText;
        oDiv.style.display = "block";

        var iLeft = Math.min(x + 12, window.innerWidth - oDiv.offsetWidth - 8);
        var iTop = y + 16;
        if (iTop + oDiv.offsetHeight > window.innerHeight - 8) {
          iTop = y - oDiv.offsetHeight - 8;
        }
        oDiv.style.left = Math.max(8, iLeft) + "px";
        oDiv.style.top = Math.max(8, iTop) + "px";
      },

      _hideNotHover: function () {
        clearTimeout(this._iHoverTimer);
        this._oHoverEl = null;
        if (this._oHoverDom) this._oHoverDom.style.display = "none";
      },

      /**
       * Miktar inputu (idMenge / idMengeOP) odaklanınca: satırı vurgula ve
       * mevcut değeri seç → yazılan değer eskisinin yerine geçer.
       */
      _onMengeFocus: function (oInput, bIn) {
        if (!oInput || oInput.tagName !== "INPUT" || !oInput.closest) return;
        var oTable = this.byId("lineItemsList");
        var oTableDom = oTable && oTable.getDomRef();
        if (!oTableDom || !oTableDom.contains(oInput)) return;
        if (!oInput.closest("[id*='idMenge']")) return;

        // Sınıfı kontrole ekle: miktar değişince satır yeniden çizilse de kalır
        var oRowDom = oInput.closest(".sapMLIB");
        var oRow = oRowDom && sap.ui.getCore().byId(oRowDom.id);
        if (oRow) oRow.toggleStyleClass("telselAktifSatir", bIn);

        if (bIn) {
          this._oMengeSecInput = oInput;
          setTimeout(function () {
            if (document.activeElement === oInput) oInput.select();
          }, 0);
        } else if (this._oMengeSecInput === oInput) {
          this._oMengeSecInput = null;
        }
      },

      // --- Kampanya tablosu -------------------------------------------

      formatUrunler: function (sUrunler) {
        return sUrunler ? sUrunler.split("; ").join("\n") : "";
      },

      formatGecerlilik: function (vDatab, vDatbi) {
        var sBas = this._formatTarih(vDatab);
        var sBit = this._formatTarih(vDatbi);
        if (!sBas && !sBit) return "";
        return sBas + " – " + sBit;
      },

      onPressFiltreleriTemizle: function (e) {
        this.onSetSelectionModel();
        this.onSetDetailModel();
      },

      onMessagePopoverPress: function (e) {
        this._getMessagePopover().openBy(e.getSource());
      },

      _isTpmProduct: function (vValue) {
        if (vValue === true || vValue === 1) {
          return true;
        }

        if (typeof vValue === "string") {
          var sValue = vValue.trim().toUpperCase();
          return sValue === "X" || sValue === "TRUE" || sValue === "1";
        }

        return false;
      },

      _normalizeSiparisData: function (oData) {
        var oSelection = this.getModel("selectionModel");

        if (!oData || !oData.results) {
          if (oSelection) {
            oSelection.setProperty("/MinSipAdtVisible", false);
          }
          return oData || { results: [] };
        }

        var bMinSipAdtVisible = oData.results.some(function (oItem) {
          var fMinSipAdt = parseFloat(oItem.MinSipAdt);
          return !isNaN(fMinSipAdt) && fMinSipAdt > 0;
        });

        if (oSelection) {
          oSelection.setProperty("/MinSipAdtVisible", bMinSipAdtVisible);
        }

        oData.results.forEach(
          function (oItem) {
            oItem.TpmProdFlag = [
              oItem.TpmProd,
              oItem.TPMPROD,
              oItem.Tpmprod,
              oItem.Tpm_Prod,
              oItem.TPM_PROD,
            ].some(this._isTpmProduct.bind(this));
          }.bind(this),
        );

        return oData;
      },

      _applyTpmProductRowStyles: function (oTable) {
        var oLineItemsTable = oTable || this.byId("lineItemsList");

        if (!oLineItemsTable || !oLineItemsTable.getItems) {
          return;
        }

        oLineItemsTable.getItems().forEach(
          function (oItem) {
            var oContext = oItem.getBindingContext("SiparisList");
            var bTpmProduct = false;

            if (oContext) {
              bTpmProduct =
                oContext.getProperty("TpmProdFlag") === true ||
                this._isTpmProduct(oContext.getProperty("TpmProd"));
            }

            oItem.toggleStyleClass("tpmProdRow", bTpmProduct);
          }.bind(this),
        );
      },

      onUpdateFinished: function (oEvent) {
        var oSource = oEvent && oEvent.getSource && oEvent.getSource();
        var oLineItemsTable = this.byId("lineItemsList");

        if (oSource === oLineItemsTable) {
          this._applyTpmProductRowStyles(oLineItemsTable);
        }
      },

      onSearch3: function (e) {
        var oView = this.getView();

        var aFilter = [];

        var ugrp = this.getView()
          .byId("_IDGenComboBox2")
          .getSelectedItem()
          .getKey();
        if (ugrp !== "00") {
          aFilter.push(
            new sap.ui.model.Filter(
              "UrunGrp",
              sap.ui.model.FilterOperator.EQ,
              ugrp,
            ),
          );
        }
        oView
          .byId("lineItemsList")
          .getBinding("items")
          .filter(aFilter, "Application");
      },
      onSearchFieldLiveChange: function (event) {
        var oView = this.getView();
        const query = event.getParameter("newValue").trim();
        var aFilter = [];
        var i = /^-?\d*(\.\d+)?$/;
        if (!query.match(i)) {
          aFilter.push(
            new sap.ui.model.Filter(
              "Maktx",
              sap.ui.model.FilterOperator.Contains,
              query,
            ),
          );
        } else {
          aFilter.push(
            new sap.ui.model.Filter(
              "Matnr",
              sap.ui.model.FilterOperator.Contains,
              query,
            ),
          );
        }

        oView
          .byId("lineItemsList")
          .getBinding("items")
          .filter(aFilter, "Application");
      },

      handleSearch: function (oEvent) {
        var sValue = oEvent.getParameter("value");
        var aFilter = [];
        var i = /^-?\d*(\.\d+)?$/;
        if (!sValue.match(i)) {
          aFilter.push(
            new sap.ui.model.Filter(
              "Maktx",
              sap.ui.model.FilterOperator.Contains,
              sValue,
            ),
          );
        } else {
          aFilter.push(
            new sap.ui.model.Filter(
              "Matnr",
              sap.ui.model.FilterOperator.Contains,
              sValue,
            ),
          );
        }
        var oBinding = oEvent.getSource().getBinding("items");
        oBinding.filter([aFilter]);
      },

      onFilterPosts: function (e) {
        // build filter array
        var aFilter = [];
        var sQuery = e.getParameter("query");
        if (sQuery) {
          aFilter.push(
            new sap.ui.model.Filter(
              "Search",
              sap.ui.model.FilterOperator.Contains,
              sQuery,
            ),
          );
        }

        var idMusteri = this.getView().byId("_idMusteri").getValue();
        aFilter.push(
          new sap.ui.model.Filter(
            "idMusteri",
            sap.ui.model.FilterOperator.EQ,
            idMusteri,
          ),
        );
      },
      _getMessagePopover: function () {
        if (!this._oMessagePopover) {
          this._oMessagePopover = sap.ui.xmlfragment(
            this.getView().getId(),
            "zfiotelselkokpit.fragment.MessagePopover",
            this,
          );
          this.getView().addDependent(this._oMessagePopover);
        }
        return this._oMessagePopover;
      },
      getMessage: function (e) {
        var t = this.getView().getModel("i18n").getResourceBundle().getText(e);
        r.show(t, { duration: 3e3, width: "25em" });
      },
      onSearch2: function (oEvent) {
        if (oEvent.getParameters().refreshButtonPressed) {
          // Search field's 'refresh' button has been pressed.
          // This is visible if you select any main list item.
          // In this case no new search is triggered, we only
          // refresh the list binding.
          this.onRefresh();
        } else {
          var aFilters = this.getView().byId("smartFilterBar").getFilters();
          var oMultiComboBox = this.getView().byId("multiComboBox");
          var aCountKeys = oMultiComboBox.getSelectedKeys();
          for (var i = 0; i < aCountKeys.length; i++) {
            var newFilter = new sap.ui.model.Filter(
              "UrunGrp",
              sap.ui.model.FilterOperator.EQ,
              aCountKeys[i],
            );
            if (aCountKeys.length > 0) {
              aFilters.push(newFilter);
            }
          }
          this.getView()
            .byId("lineItemsList")
            .getBinding("items")
            .filter(new sap.ui.model.Filter(aFilters, true));
          // this.getView().byId("lineItemsList").getBinding("items").filter(aFilters);
        }
      },
      onChangeDate: function (oEvent) {
        var l = this.getModel("selectionModel");

        var fromDate = this.byId("idDate1").getDateValue();
        var h = fromDate.getDay();
        if (h === 0) {
          sap.m.MessageToast.show("Pazar günü seçilemez!");
          this.getView()
            .byId("idDate1")
            .setValue(this.selectionModel.oData.Vdatu);
          return;
        }
        var l = this.getModel("selectionModel");
        l.setProperty("/Vdatu", oEvent.getParameter("newValue"));
      },
      _fixUtcProblem: function (t) {
        if (t) {
          return new Date(e.getTime() - e.getTimezoneOffset() * 60 * 1e3);
        } else {
          return t;
        }
      },
      onClipboardPaste: function (oEvent) {
        // // Tarayıcının standart yapıştırma işlemini durdur
        // oEvent.preventDefault();
        // // Panodaki veriyi al
        // var sClipboardText = (
        //   oEvent.originalEvent || oEvent
        // ).clipboardData.getData("text/plain");
        // if (!sClipboardText) {
        //   return;
        // }
        // // Excel'den gelen veriyi satırlara böl
        // var aRows = sClipboardText.split(/\r\n|\n/);
        // // Tablonun bağlı olduğu modeli al
        // var oModel = this.getView().getModel("myViewModel"); // Model adınızı buraya yazın
        // var aTableData = oModel.getProperty("/UrunListesi"); // Binding path'inizi buraya yazın
        // var iUpdatedRowCount = 0;
      },

      onPasteFromClipboardBtnPress: async function () {
        // 1. Güvenlik için sayfanın odakta olduğundan emin ol
        if (!document.hasFocus()) {
          window.focus();
          // Chrome'un odağı algılaması için çok kısa bir bekleme süresi tanıyın
          await new Promise((resolve) => setTimeout(resolve, 100));
        }

        if (!navigator.clipboard || !navigator.clipboard.readText) {
          MessageBox.warning(
            "Tarayıcınız Pano (Clipboard) API'sini desteklemiyor veya HTTP (güvensiz) bağlantıdasınız.",
          );
          return;
        }

        try {
          // 2. Panoyu oku
          const sClipboardText = await navigator.clipboard.readText();

          if (!sClipboardText) {
            MessageToast.show("Pano boş veya kopyalanmış metin bulunamadı.");
            return;
          }

          // Context (this) kaybını önlemek için fonksiyonu normal çağırın
          this._processPastedData(sClipboardText);
        } catch (err) {
          console.error("Clipboard okuma hatası:", err);

          if (err.name === "NotAllowedError") {
            MessageBox.warning(
              "Panoya erişilemedi. Lütfen sayfanın boş bir yerine tıklayıp (odağı sayfaya alıp) tekrar deneyin.",
            );
          } else {
            MessageBox.error("Pano okuma hatası: " + err.message);
          }
        }
      },

      //       onPasteFromClipboardBtnPress: function () {
      // // 1. Güvenlik için sayfanın odakta olduğundan emin ol
      //     if (!document.hasFocus()) {
      //         window.focus();
      //     }

      //     if (navigator.clipboard && navigator.clipboard.readText) {
      //         // 2. Panoyu oku
      //         navigator.clipboard.readText()
      //             .then(function (sClipboardText) {
      //                 if (!sClipboardText) {
      //                     MessageToast.show("Pano boş veya kopyalanmış metin bulunamadı.");
      //                     return;
      //                 }

      //                 this._processPastedData(sClipboardText);

      //             }.bind(this))
      //             .catch(function (err) {
      //                 // Hata "Document is not focused" ise kullanıcıyı uyar
      //                 if (err.name === "NotAllowedError") {
      //                     MessageBox.warning("Panoya erişilemedi. Lütfen sayfanın boş bir yerine tıklayıp (odağı sayfaya alıp) tekrar deneyin.");
      //                 } else {
      //                     MessageBox.error("Pano okuma hatası: " + err.message);
      //                 }
      //                 console.error("Clipboard okuma hatası:", err);
      //             });
      //     } else {
      //         MessageBox.warning("Tarayıcınız Pano (Clipboard) API'sini desteklemiyor veya güvensiz bir bağlantıdasınız.");
      //     }
      //         // // Tarayıcının Clipboard API'yi destekleyip desteklemediğini kontrol et
      //         // if (navigator.clipboard && navigator.clipboard.readText) {
      //         //   // Panodaki metni asenkron olarak oku
      //         //   navigator.clipboard
      //         //     .readText()
      //         //     .then(
      //         //       function (sClipboardText) {
      //         //         if (!sClipboardText) {
      //         //           MessageToast.show(
      //         //             "Pano boş veya kopyalanmış metin bulunamadı.",
      //         //           );
      //         //           return;
      //         //         }

      //         //         // Okunan veriyi işlemek üzere asıl fonksiyona gönder
      //         //         this._processPastedData(sClipboardText);
      //         //       }.bind(this),
      //         //     )
      //         //     .catch(function (err) {
      //         //       // Kullanıcı pano erişimine izin vermemiş olabilir
      //         //       MessageBox.error(
      //         //         "Panoya erişim reddedildi veya bir hata oluştu. Lütfen tarayıcı izinlerinizi kontrol edin.",
      //         //       );
      //         //       console.error("Clipboard okuma hatası:", err);
      //         //     });
      //         // } else {
      //         //   MessageBox.warning(
      //         //     "Tarayıcınız Pano (Clipboard) API'sini desteklemiyor veya güvensiz (HTTP) bir bağlantıdasınız.",
      //         //   );
      //         // }
      //       },
      _processPastedData: function (sClipboardText) {
        // Excel'den gelen veriyi satırlara böl
        var aRows = sClipboardText.split(/\r\n|\n/);

        // Tablonun bağlı olduğu modeli al
        var oModel = this.getView().getModel("SiparisList"); // Model adınızı buraya yazın
        var aTableData = oModel.getProperty("/results"); 

        if (!aTableData) {
          return;
        }

        var iUpdatedRowCount = 0;

        // Panodan gelen her bir satır için döngü
        aRows.forEach(function (sRow) {
          if (!sRow.trim()) return; // Boş satırları atla

          // Satırı sütunlara böl (Excel'de hücreler arası Tab (\t) ile ayrılır)
          var aCells = sRow.split("\t");

          // Kullanıcı en az 2 sütun (Ürün Kodu ve Miktar) kopyalamış mı?
          if (aCells.length >= 2) {
            var sPastedUrunKodu = aCells[0].trim();
            var sPastedMiktar = aCells[1].trim();

            // Tablo verisi içinde bu ürün kodunu bul
            var oMatchingRow = aTableData.find(function (oRow) {
              // Tip uyuşmazlığını önlemek için integer üzerinden kıyaslama
              return parseInt(oRow.Matnr, 10) === parseInt(sPastedUrunKodu, 10);
            });

            // Eğer eşleşen ürün bulunduysa sipariş alanını güncelle
            if (oMatchingRow) {
              // Virgüllü ondalık sayıları JS'in anlayacağı noktaya çevir (Örn: 12,5 -> 12.5)
              oMatchingRow.Menge =
                parseFloat(sPastedMiktar.replace(",", ".")) || 0;
              iUpdatedRowCount++;
            }
          }
        });
        // Değişikliklerin ekrana yansıması için modeli yenile
        oModel.setProperty("/lineItemsList", aTableData);

        // Sonucu kullanıcıya bildir
        if (iUpdatedRowCount > 0) {
          MessageToast.show(
            iUpdatedRowCount + " adet ürün siparişi başarıyla aktarıldı.",
          );
        } else {
          MessageToast.show(
            "Panodaki ürün kodları tablodaki ürünlerle eşleşmedi.",
          );
        }
      },
      /**
       * Event handler for refresh event. Keeps filter, sort
       * and group settings and refreshes the list binding.
       * @public
       */
      onRefresh: function () {
        var oTable = this.byId("idPalletsTable");
        oTable.getBinding("items").refresh();
      },

      /* =========================================================== */
      /* internal methods                                            */
      /* =========================================================== */

      /**
       * Shows the selected item on the object page
       * @param {sap.m.ObjectListItem} oItem selected Item
       * @private
       */
      _showObject: function (oItem) {
        this.getRouter().navTo("object", {
          objectId: oItem
            .getBindingContext()
            .getPath()
            .substring("/SiparisSet".length),
        });
      },

      /**
       * Internal helper method to apply both filter and search state together on the list binding
       * @param {sap.ui.model.Filter[]} aTableSearchState An array of filters for the search
       * @private
       */
      _applySearch: function (aTableSearchState) {
        var oTable = this.byId("lineItemsList"),
          oViewModel = this.getModel("worklistView");
        oTable.getBinding("items").filter(aTableSearchState, "Application");
        // changes the noDataText of the list in case there are no filter results
        if (aTableSearchState.length !== 0) {
          oViewModel.setProperty(
            "/tableNoDataText",
            this.getResourceBundle().getText("worklistNoDataWithSearchText"),
          );
        }
      },
    });
  },
);
