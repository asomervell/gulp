import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorker } from "./helpers/worker.mjs";

test("real Worker/native binding blocks the old rotating-header trigger", async () => {
  const { worker, fetch } = await createWorker();
  try {
    for (let i = 0; i < 10; i++) {
      const response = await fetch("https://gulp.rsvp/api/extract", {
        method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": `spoof-${i}`, "X-Real-IP": `203.0.113.${i}` },
        body: JSON.stringify({ url: "http://localhost" }),
      });
      assert.equal(response.status, 400);
    }
    const blocked = await fetch("https://gulp.rsvp/api/summarize", { method: "POST", headers: { "X-Forwarded-For": "new-alias", "X-Real-IP": "192.0.2.77" } });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.headers.get("retry-after"), "60");
    assert.equal(blocked.headers.get("x-content-type-options"), "nosniff");
  } finally { await worker.dispose(); }
});


test("encoded API paths share the ten-request client budget", async () => {
  const { worker, fetch } = await createWorker();
  try {
    for (let i = 0; i < 10; i++) {
      const path = i % 2 ? "/%61pi/extract" : "/api/extract";
      const response = await fetch(`https://gulp.rsvp${path}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: "http://localhost" }),
      });
      assert.equal(response.status, 400);
    }
    const blocked = await fetch("https://gulp.rsvp/%61pi/extract", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(blocked.status, 429);
  } finally { await worker.dispose(); }
});

test("encoded provider routes cannot skip the shared provider guard", async () => {
  const { worker, fetch } = await createWorker({ rateLimits: {
    PROVIDER_RATE_LIMITER: { namespace_id: "570003", simple: { limit: 1, period: 60 } },
  } });
  try {
    const first = await fetch("https://gulp.rsvp/api/extract", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(first.status, 400);
    const blocked = await fetch("https://gulp.rsvp/api/%65xtract", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(blocked.status, 429);
  } finally { await worker.dispose(); }
});
