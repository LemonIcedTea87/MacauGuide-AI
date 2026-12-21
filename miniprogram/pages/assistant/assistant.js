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
    "議事亭前地幾點開放？",
    "澳門有咩已核實景點推薦？"
  ],
  resident: [
    "政府綜合服務大樓搬去邊度？",
    "中央圖書館晚上開到幾點？",
    "盧廉若公園幾點開門？",
    "政府綜合服務中心星期六開唔開？"
  ]
};

Page({
  data: {
    audience: "all",
    query: "",
    lastSubmittedQuery: "",
    suggestions: SUGGESTIONS_BY_AUDIENCE.all,
    loading: false,
    errorMessage: "",
    result: null
  },

  onLoad(options) {
    this._requestSeq = 0;

    const requested = options && options.mode;
    const audience = requested === "tourist" || requested === "resident"
      ? requested
      : "all";

    this.setData({
      audience,
      suggestions: SUGGESTIONS_BY_AUDIENCE[audience] || SUGGESTIONS_BY_AUDIENCE.all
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

  onClearQuery() {
    this.setData({
      query: ""
    });
  },

  onSuggestionTap(e) {
    const text = e.currentTarget.dataset.query;

    if (!text) {
      return;
    }

    this.setData({
      query: text
    }, () => {
      this.submitQuery();
    });
  },

  onSubmitTap() {
    this.submitQuery();
  },

  onRetryTap() {
    if (!this.data.query.trim() && this.data.lastSubmittedQuery) {
      this.setData({
        query: this.data.lastSubmittedQuery
      }, () => {
        this.submitQuery();
      });
      return;
    }

    this.submitQuery();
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

    const seq = (this._requestSeq || 0) + 1;
    this._requestSeq = seq;

    this.setData({
      loading: true,
      errorMessage: "",
      lastSubmittedQuery: trimmed
    });

    const response = await askAiAssistant({
      query: trimmed,
      audience: this.data.audience
    });

    if (seq !== this._requestSeq) {
      return;
    }

    if (!response.ok) {
      this.setData({
        loading: false,
        result: null,
        errorMessage: (response.error && response.error.message) || "暫時無法完成查詢，請稍後重試。"
      });
      return;
    }

    this.setData({
      loading: false,
      errorMessage: "",
      result: response.result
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
