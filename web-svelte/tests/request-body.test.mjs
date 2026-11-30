import assert from "node:assert/strict";
import { test } from "node:test";
import { readLimitedBody } from "../src/lib/server/request-body.ts";

test("ordinary JSON remains readable", async () => {
  const request = new Request("https://gulp.rsvp/api/extract", { method: "POST", body: '{"url":"https://example.com"}' });
  assert.deepEqual(await readLimitedBody(request, 100, (r) => r.json()), { url: "https://example.com" });
});
test("oversize declared bodies are rejected before consumption", async () => {
  const request = new Request("https://gulp.rsvp/api/extract", { method: "POST", headers: { "Content-Length": "1000" }, body: "small" });
  await assert.rejects(readLimitedBody(request, 100, (r) => r.text()), (err) => err.status === 413);
});
test("streamed bodies without Content-Length cannot bypass the cap", async () => {
  let cancelled = false;
  let chunk = 0;
  const body = new ReadableStream({ pull(controller) { controller.enqueue(new Uint8Array(60)); chunk++; }, cancel() { cancelled = true; } });
  const request = new Request("https://gulp.rsvp/api/summarize", { method: "POST", body, duplex: "half" });
  assert.equal(request.headers.has("Content-Length"), false);
  await assert.rejects(readLimitedBody(request, 100, (r) => r.arrayBuffer()), (err) => err.status === 413);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(cancelled, true);
});
