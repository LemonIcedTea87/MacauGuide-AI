// Lightweight per-isolate sliding-window rate limiter for public Worker endpoints.
// Note: For strict global rate limiting across all Cloudflare edge colos,
// layer Cloudflare WAF Rate Limiting rules on top when adding a custom domain.

const MAX_TRACKED_KEYS = 2000;

export function createRateLimiter() {
  const buckets = new Map();

  function pruneExpired(now) {
    if (buckets.size <= MAX_TRACKED_KEYS) {
      return;
    }

    for (const [key, entry] of buckets.entries()) {
      if (now >= entry.resetAt) {
        buckets.delete(key);
      }
    }
  }

  function check(key, { limit, windowMs, now = Date.now() }) {
    pruneExpired(now);

    const existing = buckets.get(key);

    if (!existing || now >= existing.resetAt) {
      const resetAt = now + windowMs;
      buckets.set(key, { count: 1, resetAt });
      return {
        allowed: true,
        limit,
        remaining: Math.max(0, limit - 1),
        retryAfterSeconds: Math.ceil(windowMs / 1000)
      };
    }

    if (existing.count >= limit) {
      return {
        allowed: false,
        limit,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000))
      };
    }

    existing.count += 1;

    return {
      allowed: true,
      limit,
      remaining: Math.max(0, limit - existing.count),
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000))
    };
  }

  return { check };
}

export function getClientIdentifier(request) {
  const cfIp = request.headers.get("CF-Connecting-IP");
  if (cfIp) {
    return cfIp.trim();
  }

  const forwarded = request.headers.get("X-Forwarded-For");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }

  return "local";
}
