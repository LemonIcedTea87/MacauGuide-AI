// Shared API configuration for the WeChat Mini Program.
// Add API_BASE_URL to the Mini Program request domain allowlist in WeChat MP Console
// before releasing to production (or enable "不校驗合法域名" during local DevTools testing).

const API_BASE_URL = "https://macauguide-api.oitmewpro87yt.workers.dev";
const REQUEST_TIMEOUT_MS = 8000;
const ENABLE_DEMO_FALLBACK = true;

module.exports = {
  API_BASE_URL,
  REQUEST_TIMEOUT_MS,
  ENABLE_DEMO_FALLBACK
};
