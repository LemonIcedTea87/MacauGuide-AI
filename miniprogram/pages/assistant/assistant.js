const {
  askAiAssistant
} = require("../../services/places");

const {
  getAssistantSuggestions,
  getMessages
} = require("../../services/i18n");

const {
  getThemeState
} = require("../../services/theme");

const {
  getCurrentUserWgs84Location
} = require("../../services/geo");

const PROXIMITY_HINT_PATTERN = /最近|附近|距離|距离|離我|离我|身邊|身边|周圍|周围|周邊|周边|邊間近|邊個近|哪間近|哪家近|哪個近|多遠|多远|幾遠|几远|\b(nearest|closest|nearby|near me|around me|how far|distance|mais proximo|mais proxima|mais perto|perto de mim|distancia)\b/i;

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
    ...getThemeState(),
    lang: "zh",
    t: getMessages("zh"),
    audience: "all",
    query: "",
    suggestions: getAssistantSuggestions("all", "zh"),
    messages: [],
    loading: false,
    scrollTarget: ""
  },

  onLoad(options) {
    this._msgCounter = 0;

    const app = getApp();
    const theme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
    const lang = app && typeof app.getLang === "function" ? app.getLang() : "zh";
    const t = getMessages(lang);
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar();
    }
    wx.setNavigationBarTitle({ title: t.navAssistant });
    const requested = options && options.mode;
    const audience = requested === "tourist" || requested === "resident" || requested === "all"
      ? requested
      : "all";

    const initialQuery = options && options.q
      ? decodeURIComponent(options.q).trim()
      : (app && typeof app.consumePendingAiQuery === "function" ? app.consumePendingAiQuery() : "");

    this.setData({
      ...getThemeState(theme),
      lang,
      t,
      audience,
      query: initialQuery,
      suggestions: getAssistantSuggestions(audience, lang)
    }, () => {
      if (initialQuery) {
        this.submitQuery();
      }
    });
  },

  onShow() {
    const app = getApp();
    const theme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
    const lang = app && typeof app.getLang === "function" ? app.getLang() : "zh";
    const t = getMessages(lang);
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar();
    }
    if (app && typeof app.syncTabBar === "function") {
      app.syncTabBar(this, { active: "assistant" });
    }
    wx.setNavigationBarTitle({ title: t.navAssistant });
    const pendingQuery = app && typeof app.consumePendingAiQuery === "function"
      ? app.consumePendingAiQuery()
      : "";
    const nextData = {
      ...getThemeState(theme),
      lang,
      t,
      suggestions: getAssistantSuggestions(this.data.audience, lang)
    };
    if (pendingQuery) {
      nextData.query = pendingQuery;
    }
    this.setData(nextData, () => {
      if (pendingQuery && !this.data.loading) {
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

    this.setData({
      audience,
      suggestions: getAssistantSuggestions(audience, this.data.lang)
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

    const copiedTitle = this.data.t.toastCopiedAnswer;
    wx.setClipboardData({
      data: text,
      success() {
        wx.showToast({
          title: copiedTitle,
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
        title: this.data.t.toastEnterQuery,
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

    const wantsProximity = PROXIMITY_HINT_PATTERN.test(trimmed);
    const userLocation = await getCurrentUserWgs84Location({
      promptIfNeeded: wantsProximity
    });

    const response = await askAiAssistant({
      query: trimmed,
      audience: this.data.audience,
      lang: this.data.lang,
      history,
      userLocation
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
