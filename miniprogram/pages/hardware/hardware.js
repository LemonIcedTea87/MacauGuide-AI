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

function isBluetoothUnsupported(err) {
  if (err && Number(err.errCode) === 10009) {
    return true;
  }

  const message = String((err && err.errMsg) || "").toLowerCase();

  return /暂不支持|暫不支援|暂不支援|不支援|不支持|not support|unsupported|platform|平台|devtools|developer tools|simulator/.test(message);
}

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

  onToggleBleScan() {
    if (this.data.bleScanning) {
      this.stopBleScan();
      return;
    }

    if (typeof wx.openBluetoothAdapter !== "function") {
      this.setData({
        bleMessage: this.data.t.bleUnsupported
      });
      return;
    }

    this.setData({
      bleMessage: "正在初始化藍牙並搜尋附近的 MG-NODE-* ESP32 感知節點...",
      bleDevices: []
    });

    wx.openBluetoothAdapter({
      success: () => {
        this._bleFoundHandler = res => {
          const found = Array.isArray(res && res.devices) ? res.devices : [];
          if (found.length === 0) {
            return;
          }

          const current = this.data.bleDevices.slice();
          let changed = false;

          found.forEach(dev => {
            const name = dev.localName || dev.name || "";
            const placeId = parseBleDeviceName(name);
            if (!placeId) {
              return;
            }
            const idx = current.findIndex(item => item.deviceId === dev.deviceId);
            const entry = {
              deviceId: dev.deviceId,
              localName: name,
              placeId,
              rssi: typeof dev.RSSI === "number" ? dev.RSSI : -70
            };
            if (idx >= 0) {
              current[idx] = entry;
            } else {
              current.push(entry);
            }
            changed = true;
          });

          if (changed) {
            current.sort((a, b) => b.rssi - a.rssi);
            this.setData({
              bleDevices: current,
              bleMessage: `已偵測到 ${current.length} 個附近 ESP32 感知節點，點擊即可開啟對應地點。`
            });
          }
        };

        if (typeof wx.onBluetoothDeviceFound === "function") {
          wx.onBluetoothDeviceFound(this._bleFoundHandler);
        }

        wx.startBluetoothDevicesDiscovery({
          allowDuplicatesKey: false,
          success: () => {
            this.setData({
              bleScanning: true,
              bleMessage: "藍牙掃描中：靠近已開機的 ESP32 感知盒（廣播名稱 MG-NODE-*）將自動顯示。"
            });
          },
          fail: err => {
            this.setData({
              bleScanning: false,
              bleMessage: isBluetoothUnsupported(err)
                ? this.data.t.bleUnsupported
                : this.data.t.bleUnavailable
            });
          }
        });
      },
      fail: err => {
        this.setData({
          bleScanning: false,
          bleMessage: isBluetoothUnsupported(err)
            ? this.data.t.bleUnsupported
            : this.data.t.bleUnavailable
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

    if (this.data.bleScanning) {
      if (typeof wx.stopBluetoothDevicesDiscovery === "function") {
        wx.stopBluetoothDevicesDiscovery({});
      }
      if (typeof wx.closeBluetoothAdapter === "function") {
        wx.closeBluetoothAdapter({});
      }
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

    const node = (this.data.nodes || []).find(item => item.deviceId === deviceId);
    if (!node) {
      return;
    }

    if (!node.isOnline) {
      wx.showToast({
        title: this.data.t.hwLocateOffline,
        icon: "none"
      });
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
      const isOffline = Boolean(res.error && res.error.code === "DEVICE_OFFLINE");
      wx.showToast({
        title: isOffline
          ? this.data.t.hwLocateOffline
          : (res.error && res.error.message) || "發送亮燈指令失敗",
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
