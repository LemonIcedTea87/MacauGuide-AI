const {
  fetchHardwareNodes,
  parseBleDeviceName,
  parseNfcPlaceId,
  triggerDeviceLocate
} = require("../../services/hardware");

const {
  getMessages,
  getNfcSampleCards
} = require("../../services/i18n");

const {
  getThemeState
} = require("../../services/theme");

Page({
  data: {
    ...getThemeState(),
    lang: "zh",
    t: getMessages("zh"),
    nfcSampleCards: getNfcSampleCards("zh"),
    nfcListening: false,
    nfcMessage: "",
    bleScanning: false,
    bleMessage: "",
    bleDevices: [],
    nodes: [],
    loadingNodes: true,
    nodesError: "",
    locatingDeviceId: ""
  },

  onLoad() {
    this._nfcAdapter = null;
    this._bleFoundHandler = null;
    this._bleAdapterOpen = false;
    this._bleSeenIds = {};
    this._bleSeenCount = 0;
    this._syncTheme();
    this.loadNodes();
  },

  onShow() {
    this._syncTheme();
  },

  onUnload() {
    this.stopNfcScan();
    this.stopBleScan();
  },

  onPullDownRefresh() {
    this.loadNodes({ isPullRefresh: true });
  },

  _syncTheme() {
    const app = getApp();
    const theme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
    const lang = app && typeof app.getLang === "function" ? app.getLang() : "zh";
    const t = getMessages(lang);
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar({ isHero: true });
    }
    wx.setNavigationBarTitle({ title: t.navHardware });
    const langChanged = lang !== this.data.lang;
    this.setData({
      ...getThemeState(theme),
      lang,
      t,
      nfcSampleCards: getNfcSampleCards(lang)
    }, () => {
      if (langChanged) {
        this.loadNodes();
      }
    });
  },

  async loadNodes(options) {
    const isPullRefresh = Boolean(options && options.isPullRefresh);
    if (!isPullRefresh) {
      this.setData({
        loadingNodes: true,
        nodesError: ""
      });
    }

    const res = await fetchHardwareNodes({ lang: this.data.lang });
    if (isPullRefresh) {
      wx.stopPullDownRefresh();
    }

    if (!res.ok) {
      this.setData({
        loadingNodes: false,
        nodesError: (res.error && res.error.message) || "無法取得雲端硬體節點列表。"
      });
      return;
    }

    this.setData({
      loadingNodes: false,
      nodesError: "",
      nodes: res.items
    });
  },

  onRefreshNodes() {
    this.loadNodes();
  },

  onToggleNfcScan() {
    if (this.data.nfcListening) {
      this.stopNfcScan();
      return;
    }

    if (typeof wx.getNFCAdapter !== "function") {
      this.setData({
        nfcMessage: "目前微信版本或環境不支援 NFC API（僅 Android 真機支援），請使用下方「模擬觸碰葡磚導覽卡」體驗。"
      });
      return;
    }

    try {
      const adapter = wx.getNFCAdapter();
      this._nfcAdapter = adapter;

      adapter.onDiscovered(res => {
        const records = Array.isArray(res && res.messages)
          ? res.messages.reduce((acc, msg) => acc.concat(msg.records || []), [])
          : [];

        let matchedPlaceId = "";
        for (let i = 0; i < records.length; i += 1) {
          const parsed = parseNfcPlaceId(records[i]);
          if (parsed) {
            matchedPlaceId = parsed;
            break;
          }
        }

        if (matchedPlaceId) {
          this.stopNfcScan();
          this.setData({
            nfcMessage: `已感應葡磚導覽卡（${matchedPlaceId}），正在開啟地點詳情...`
          });
          wx.navigateTo({
            url: `/pages/detail/detail?id=${encodeURIComponent(matchedPlaceId)}`
          });
        } else {
          this.setData({
            nfcMessage: "已偵測到 NFC 標籤，但內容非澳門指南格式（macauguide:place:<id>）。"
          });
        }
      });

      adapter.startDiscovery({
        success: () => {
          this.setData({
            nfcListening: true,
            nfcMessage: "NFC 已啟動：請將手機背面輕觸 NTAG215 葡磚導覽卡。"
          });
        },
        fail: err => {
          this.setData({
            nfcListening: false,
            nfcMessage: `無法啟動 NFC（${(err && err.errMsg) || "此裝置或開發者工具不支援"}），可使用下方模擬卡測試。`
          });
        }
      });
    } catch (error) {
      this.setData({
        nfcListening: false,
        nfcMessage: "此環境不支援微信 NFC 讀卡，可使用下方「模擬觸碰葡磚導覽卡」驗證 NDEF 解析跳轉。"
      });
    }
  },

  stopNfcScan() {
    if (this._nfcAdapter && typeof this._nfcAdapter.stopDiscovery === "function") {
      try {
        this._nfcAdapter.stopDiscovery();
      } catch (e) {
        // Ignore cleanup errors on unsupported simulators
      }
    }
    this._nfcAdapter = null;
    if (this.data.nfcListening) {
      this.setData({ nfcListening: false });
    }
  },

  onSimulateNfcTap(e) {
    const payload = e.currentTarget.dataset.payload;
    const label = e.currentTarget.dataset.label || "";
    const placeId = parseNfcPlaceId(payload);

    if (!placeId) {
      wx.showToast({
        title: "無法解析導覽卡格式",
        icon: "none"
      });
      return;
    }

    this.setData({
      nfcMessage: `模擬讀取 NDEF「${payload}」成功，正在開啟「${label}」...`
    });

    wx.navigateTo({
      url: `/pages/detail/detail?id=${encodeURIComponent(placeId)}`
    });
  },

  _bleText(key, arg) {
    const lang = this.data.lang || "zh";
    const dict = {
      zh: {
        unsupported: "目前環境不支援微信藍牙 API。",
        initializing: "正在初始化藍牙並搜尋附近的 MG-NODE-* ESP32 感知節點...",
        scanning: "藍牙掃描中：靠近已開機的 ESP32 感知盒（廣播名稱 MG-NODE-*）將自動顯示。",
        scanningWithSeen: count => `藍牙掃描中（已偵測到 ${count} 個附近藍牙裝置，等待 MG-NODE-*）...`,
        found: count => `已偵測到 ${count} 個附近 ESP32 感知節點，點擊即可開啟對應地點。`,
        startFail: msg => `無法開始藍牙掃描（${msg}）。請確認手機系統藍牙與微信藍牙權限皆已開啟。`,
        openFail: msg => `無法啟動藍牙（${msg}）。請在真機開啟系統藍牙，並於「設定 → 微信」允許使用藍牙。`
      },
      en: {
        unsupported: "WeChat Bluetooth API is not available in this environment.",
        initializing: "Initializing Bluetooth and scanning for nearby MG-NODE-* ESP32 beacons...",
        scanning: "Scanning: move closer to a powered ESP32 node (MG-NODE-*) to detect it automatically.",
        scanningWithSeen: count => `Scanning (${count} nearby BLE devices seen, waiting for MG-NODE-*)...`,
        found: count => `Detected ${count} nearby ESP32 sensor node(s). Tap to open place details.`,
        startFail: msg => `Could not start BLE scan (${msg}). Check system Bluetooth and WeChat Bluetooth permission.`,
        openFail: msg => `Bluetooth unavailable (${msg}). Enable Bluetooth on your phone and allow WeChat Bluetooth access.`
      },
      pt: {
        unsupported: "A API Bluetooth do WeChat não está disponível neste ambiente.",
        initializing: "A inicializar Bluetooth e a procurar nós ESP32 MG-NODE-* próximos...",
        scanning: "A procurar: aproxime-se de um nó ESP32 ligado (MG-NODE-*) para deteção automática.",
        scanningWithSeen: count => `A procurar (${count} dispositivos BLE próximos detetados, a aguardar MG-NODE-*)...`,
        found: count => `Detetados ${count} nó(s) ESP32 próximos. Toque para abrir o local.`,
        startFail: msg => `Não foi possível iniciar a pesquisa BLE (${msg}). Verifique o Bluetooth e a permissão do WeChat.`,
        openFail: msg => `Bluetooth indisponível (${msg}). Ative o Bluetooth no telemóvel e autorize o WeChat.`
      }
    };
    const pack = dict[lang] || dict.zh;
    const entry = pack[key];
    return typeof entry === "function" ? entry(arg) : entry;
  },

  _processBleDevices(found) {
    if (!Array.isArray(found) || found.length === 0) {
      return;
    }

    const current = this.data.bleDevices.slice();
    let matchedChanged = false;
    let seenChanged = false;

    found.forEach(dev => {
      if (!dev) {
        return;
      }
      const devId = String(dev.deviceId || "");
      if (devId && !this._bleSeenIds[devId]) {
        this._bleSeenIds[devId] = true;
        this._bleSeenCount += 1;
        seenChanged = true;
      }

      const candidates = [dev.localName, dev.name];
      let matchedName = "";
      let placeId = "";
      for (let i = 0; i < candidates.length; i += 1) {
        const candidate = String(candidates[i] || "").trim();
        const parsed = parseBleDeviceName(candidate);
        if (parsed) {
          matchedName = candidate;
          placeId = parsed;
          break;
        }
      }
      if (!placeId) {
        return;
      }

      const rssi = typeof dev.RSSI === "number" ? dev.RSSI : -70;
      const idx = current.findIndex(item => item.deviceId === devId);
      const entry = {
        deviceId: devId,
        localName: matchedName,
        placeId,
        rssi
      };
      if (idx >= 0) {
        if (current[idx].localName !== entry.localName || Math.abs(current[idx].rssi - entry.rssi) >= 2) {
          current[idx] = entry;
          matchedChanged = true;
        }
      } else {
        current.push(entry);
        matchedChanged = true;
      }
    });

    if (matchedChanged) {
      current.sort((a, b) => b.rssi - a.rssi);
      this.setData({
        bleDevices: current,
        bleMessage: this._bleText("found", current.length)
      });
    } else if (seenChanged && current.length === 0 && this.data.bleScanning) {
      this.setData({
        bleMessage: this._bleText("scanningWithSeen", this._bleSeenCount)
      });
    }
  },

  onToggleBleScan() {
    if (this.data.bleScanning) {
      this.stopBleScan();
      return;
    }

    if (typeof wx.openBluetoothAdapter !== "function") {
      this.setData({
        bleMessage: this._bleText("unsupported")
      });
      return;
    }

    this._bleSeenIds = {};
    this._bleSeenCount = 0;
    this.setData({
      bleMessage: this._bleText("initializing"),
      bleDevices: []
    });

    wx.openBluetoothAdapter({
      success: () => {
        this._bleAdapterOpen = true;
        this._bleFoundHandler = res => {
          this._processBleDevices(res && res.devices);
        };

        if (typeof wx.onBluetoothDeviceFound === "function") {
          wx.onBluetoothDeviceFound(this._bleFoundHandler);
        }

        wx.startBluetoothDevicesDiscovery({
          allowDuplicatesKey: true,
          interval: 500,
          success: () => {
            this.setData({
              bleScanning: true,
              bleMessage: this._bleText("scanning")
            });
            if (typeof wx.getBluetoothDevices === "function") {
              wx.getBluetoothDevices({
                success: res => {
                  this._processBleDevices(res && res.devices);
                }
              });
            }
          },
          fail: err => {
            this.stopBleScan();
            this.setData({
              bleScanning: false,
              bleMessage: this._bleText("startFail", (err && err.errMsg) || "permission required")
            });
          }
        });
      },
      fail: err => {
        this._bleAdapterOpen = false;
        this.setData({
          bleScanning: false,
          bleMessage: this._bleText("openFail", (err && err.errMsg) || "BLE unavailable")
        });
      }
    });
  },

  stopBleScan() {
    if (this._bleFoundHandler && typeof wx.offBluetoothDeviceFound === "function") {
      try {
        wx.offBluetoothDeviceFound(this._bleFoundHandler);
      } catch (e) {
        // Ignore cleanup errors
      }
    }
    this._bleFoundHandler = null;

    if (this.data.bleScanning && typeof wx.stopBluetoothDevicesDiscovery === "function") {
      wx.stopBluetoothDevicesDiscovery({});
    }
    if ((this.data.bleScanning || this._bleAdapterOpen) && typeof wx.closeBluetoothAdapter === "function") {
      wx.closeBluetoothAdapter({});
    }
    this._bleAdapterOpen = false;
    if (this.data.bleScanning) {
      this.setData({
        bleScanning: false
      });
    }
  },

  onOpenPlaceDetail(e) {
    const placeId = e.currentTarget.dataset.placeId;
    if (!placeId) {
      return;
    }

    wx.navigateTo({
      url: `/pages/detail/detail?id=${encodeURIComponent(placeId)}`
    });
  },

  async onLocateNode(e) {
    const deviceId = e.currentTarget.dataset.deviceId;
    if (!deviceId || this.data.locatingDeviceId) {
      return;
    }

    this.setData({
      locatingDeviceId: deviceId
    });

    const res = await triggerDeviceLocate(deviceId);
    this.setData({
      locatingDeviceId: ""
    });

    if (!res.ok) {
      wx.showToast({
        title: (res.error && res.error.message) || "發送亮燈指令失敗",
        icon: "none"
      });
      return;
    }

    wx.showToast({
      title: this.data.t.hwLocateSentToast,
      icon: "none"
    });
  }
});
