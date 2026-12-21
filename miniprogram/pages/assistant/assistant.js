const {
  askAiAssistant
} = require("../../services/places");

const SUGGESTIONS_BY_AUDIENCE = {
  all: [
    "而家仲有邊啲地方開緊？",
    "大三巴星期二幾點休館？",
    "關閘同青茂口岸通關時間有咩分別？",
    "政府綜合服務大樓搬去邊度？"
  ],
  tourist: [
    "而家仲有邊啲景點開緊？",
    "大三巴星期二幾點休館？",
    "威尼斯人購物中心營業到幾點？",
    "澳門旅遊塔觀光層幾點開？"
  ],
  resident: [
    "而家仲有邊啲圖書館或口岸開緊？",
    "青茂口岸係咪24小時通關？",
    "澳門輕軌媽閣站尾班車幾點？",
    "政府綜合服務大樓搬去邊度？"
  ]
};

function buildHistoryPayload(messages) {
  const history = [];

  (messages || []).forEach(msg => {
    if (msg.role === "user" && msg.text) {
      history.push({
        role: "user",
        content: msg.text
      });
    } else if (msg.role === "assistant" && msg.result && msg.result.answer) {
      history.push({
        role: "assistant",
        content: msg.result.answer,
        placeIds: (msg.result.matchedPlaces || []).map(p => p.id)
      });
    }
  });

  return history.slice(-6);
}

Page({
  data: {
    theme: "light",
    themeClass: "theme-light",
    audience: "all",
    query: "",
    suggestions: SUGGESTIONS_BY_AUDIENCE.all,
    messages: [],
    loading: false,
    scrollTarget: ""
  },

  onLoad(options) {
    this._msgCounter = 0;

    const app = getApp();
    const fallbackMode = app && typeof app.getMode === "function" ? app.getMode() : "all";
    const theme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar();
    }
    const requested = options && options.mode;
    const audience = requested === "tourist" || requested === "resident" || requested === "all"
      ? requested
      : fallbackMode;

    const initialQuery = options && options.q ? decodeURIComponent(options.q).trim() : "";

    this.setData({
      theme,
      themeClass: `theme-${theme}`,
      audience,
      query: initialQuery,
      suggestions: SUGGESTIONS_BY_AUDIENCE[audience] || SUGGESTIONS_BY_AUDIENCE.all
    }, () => {
      if (initialQuery) {
        this.submitQuery();
      }
    });
  },

  onShow() {
    const app = getApp();
    const theme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar();
    }
    this.setData({
      theme,
      themeClass: `theme-${theme}`
    });
  },

  onAudienceChange(e) {
    const audience = e.currentTarget.dataset.audience;

    if (
      (audience !== "all" && audience !== "tourist" && audience !== "resident") ||
      audience === this.data.audience
    ) {
      return;
    }

    if (audience === "tourist" || audience === "resident") {
      const app = getApp();
      if (app && typeof app.setMode === "function") {
        app.setMode(audience);
      }
    }

    this.setData({
      audience,
      suggestions: SUGGESTIONS_BY_AUDIENCE[audience] || SUGGESTIONS_BY_AUDIENCE.all
    });
  },

  onQueryInput(e) {
    this.setData({
      query: e.detail.value
    });
  },

  onSuggestionTap(e) {
    const text = e.currentTarget.dataset.query;
    if (!text || this.data.loading) {
      return;
    }

    this.setData({
      query: text
    }, () => {
      this.submitQuery();
    });
  },

  onClearConversation() {
    this.setData({
      messages: [],
      loading: false
    });
  },

  onSubmitTap() {
    if (this.data.loading) {
      return;
    }
    this.submitQuery();
  },

  onRetryMessageTap(e) {
    const query = e.currentTarget.dataset.query;
    if (!query || this.data.loading) {
      return;
    }

    this.setData({
      query
    }, () => {
      this.submitQuery();
    });
  },

  onCopyAnswerTap(e) {
    const text = e.currentTarget.dataset.text;
    if (!text) {
      return;
    }

    wx.setClipboardData({
      data: text,
      success() {
        wx.showToast({
          title: "已複製回答內容",
          icon: "none"
        });
      }
    });
  },

  onToggleCitations(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) {
      return;
    }

    this.setData({
      messages: this.data.messages.map(msg =>
        msg.id === id
          ? { ...msg, citationsExpanded: !msg.citationsExpanded }
          : msg
      )
    });
  },

  async submitQuery() {
    const trimmed = String(this.data.query || "").trim();

    if (!trimmed) {
      wx.showToast({
        title: "請先輸入想詢問的問題",
        icon: "none"
      });
      return;
    }

    wx.hideKeyboard();

    const history = buildHistoryPayload(this.data.messages);
    const userId = `msg_${++this._msgCounter}`;
    const aiId = `msg_${++this._msgCounter}`;

    const nextMessages = [
      ...this.data.messages,
      {
        id: userId,
        role: "user",
        text: trimmed
      },
      {
        id: aiId,
        role: "assistant",
        query: trimmed,
        loading: true,
        citationsExpanded: false,
        errorMessage: "",
        result: null
      }
    ];

    this.setData({
      query: "",
      loading: true,
      messages: nextMessages,
      scrollTarget: aiId
    });

    const response = await askAiAssistant({
      query: trimmed,
      audience: this.data.audience,
      history
    });

    const updated = this.data.messages.map(msg => {
      if (msg.id !== aiId) {
        return msg;
      }

      if (!response.ok) {
        return {
          ...msg,
          loading: false,
          errorMessage: (response.error && response.error.message) || "暫時無法完成查詢，請稍後重試。",
          result: null
        };
      }

      return {
        ...msg,
        loading: false,
        errorMessage: "",
        result: response.result
      };
    });

    this.setData({
      loading: false,
      messages: updated,
      scrollTarget: aiId
    });
  },

  onPlaceTap(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) {
      return;
    }

    wx.navigateTo({
      url: `/pages/detail/detail?id=${encodeURIComponent(id)}`
    });
  }
});
