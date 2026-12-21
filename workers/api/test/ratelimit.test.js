import test from "node:test";
import assert from "node:assert/strict";
import { createRateLimiter } from "../src/ratelimit.js";

test("allows requests within window and blocks once limit is exceeded", () => {
  const limiter = createRateLimiter();
  const opts = { limit: 2, windowMs: 60_000, now: 1000 };

  const first = limiter.check("ai:1.2.3.4", opts);
  assert.equal(first.allowed, true);
  assert.equal(first.remaining, 1);

  const second = limiter.check("ai:1.2.3.4", opts);
  assert.equal(second.allowed, true);
  assert.equal(second.remaining, 0);

  const third = limiter.check("ai:1.2.3.4", opts);
  assert.equal(third.allowed, false);
  assert.equal(third.remaining, 0);
  assert.equal(third.retryAfterSeconds, 60);

  // After window expires, bucket resets.
  const reset = limiter.check("ai:1.2.3.4", { limit: 2, windowMs: 60_000, now: 61_001 });
  assert.equal(reset.allowed, true);
  assert.equal(reset.remaining, 1);
});
