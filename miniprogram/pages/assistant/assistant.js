const {
  askAiAssistant
} = require("../../services/places");

const SUGGESTIONS_BY_AUDIENCE = {
  all: [
    "大三巴星期二幾點休館？",
    "政府綜合服務大樓搬去邊度？",
    "中央圖書館晚上開到幾點？",
    "澳門博物館邊日免費？"
  ],
  tourist: [
    "大三巴星期二幾點休館？",
    "澳門博物館邊日免費？",
    "龍環葡韻幾點開放？",
    "澳門有咩已核實景點推薦？"
  ],
  resident: [
    "政府綜合服務大樓搬去邊度？",
    "氹仔圖書館地址同開放時間？",
    "石排灣郊野公園大熊貓館幾點開？",
    "盧廉若公園幾點開門？"
  ]
};

Page({
  data: {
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
    const requested = options && options.mode;
    const audience = requested === "tourist" || requested === "resident" || requested === "all"
      ? requested
      : fallbackMode;

    const initialQuery = options && options.q ? decodeURIComponent(options.q).trim() : "";

    this.setData({
      audience,
      query: initialQuery,
      suggestions: SUGGESTIONS_BY_AUDIENCE[audience] || SUGGESTIONS_BY_AUDIENCE.all
    }, () => {
      if (initialQuery) {
        this.submitQuery();
      }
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
      audience: this.data.audience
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
