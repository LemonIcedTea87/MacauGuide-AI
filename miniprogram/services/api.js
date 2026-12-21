const {
  API_BASE_URL,
  REQUEST_TIMEOUT_MS
} = require("../config/api");

function buildQueryString(params) {
  if (!params || typeof params !== "object") {
    return "";
  }

  const pairs = [];

  Object.keys(params).forEach(key => {
    const value = params[key];

    if (value === undefined || value === null || value === "") {
      return;
    }

    pairs.push(
      `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`
    );
  });

  return pairs.join("&");
}

function buildUrl(baseUrl, path, query) {
  const normalizedBase = String(baseUrl || API_BASE_URL).replace(/\/+$/, "");
  const normalizedPath = String(path || "").startsWith("/")
    ? String(path)
    : `/${String(path || "")}`;
  const queryString = buildQueryString(query);

  return queryString
    ? `${normalizedBase}${normalizedPath}?${queryString}`
    : `${normalizedBase}${normalizedPath}`;
}

function defaultRequester(options) {
  if (typeof wx === "undefined" || typeof wx.request !== "function") {
    options.fail({ errMsg: "wx.request is not available in this runtime." });
    return;
  }

  wx.request(options);
}

function mapFailureError(err) {
  const rawMessage = err && err.errMsg ? String(err.errMsg) : "";
  const lower = rawMessage.toLowerCase();

  if (lower.includes("timeout")) {
    return {
      code: "TIMEOUT",
      message: "連線逾時，請檢查網路狀態後重試。"
    };
  }

  if (lower.includes("domain list") || lower.includes("url not in domain")) {
    return {
      code: "DOMAIN_NOT_ALLOWED",
      message: "API 網域尚未加入微信小程序合法網域，請於開發者工具啟用不校驗域名或先檢視示範資料。"
    };
  }

  return {
    code: "NETWORK_ERROR",
    message: "無法連接雲端服務，請稍後重試。"
  };
}

function requestJson(options) {
  const {
    path,
    method = "GET",
    query,
    data,
    timeout = REQUEST_TIMEOUT_MS,
    baseUrl = API_BASE_URL,
    requester = defaultRequester
  } = options || {};

  const url = buildUrl(baseUrl, path, query);
  const header = {
    Accept: "application/json"
  };

  if (method !== "GET" && data !== undefined) {
    header["Content-Type"] = "application/json";
  }

  return new Promise(resolve => {
    const requestOptions = {
      url,
      method,
      timeout,
      header,
      success(res) {
        const statusCode = res && typeof res.statusCode === "number"
          ? res.statusCode
          : 0;
        const payload = res && typeof res.data === "object" && res.data !== null
          ? res.data
          : null;

        if (statusCode >= 200 && statusCode < 300 && payload && payload.ok === true) {
          resolve({
            ok: true,
            statusCode,
            data: payload.data,
            meta: payload.meta || null
          });
          return;
        }

        const apiError = payload && payload.error ? payload.error : null;

        resolve({
          ok: false,
          statusCode,
          error: {
            code: (apiError && apiError.code) || `HTTP_${statusCode || "ERROR"}`,
            message: (apiError && apiError.message) || (
              statusCode === 404
                ? "找不到請求的資料。"
                : "伺服器暫時無法回應，請稍後重試。"
            )
          }
        });
      },
      fail(err) {
        resolve({
          ok: false,
          statusCode: 0,
          error: mapFailureError(err)
        });
      }
    };

    if (data !== undefined) {
      requestOptions.data = data;
    }

    requester(requestOptions);
  });
}

module.exports = {
  buildQueryString,
  buildUrl,
  requestJson
};
