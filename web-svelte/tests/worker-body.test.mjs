import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createWorker } from "./helpers/worker.mjs";
let app;
let fetch;
before(async () => { const created = await createWorker(); app = created.worker; fetch = created.fetch; });
after(async () => { await app?.dispose(); });

test("Worker rejects JSON null as invalid input rather than crashing", async () => {
  const response = await fetch("https://gulp.rsvp/api/extract", { method: "POST", headers: { "Content-Type": "application/json" }, body: "null" });
  assert.equal(response.status, 400);
});
test("Worker JSON parser enforces the byte cap before provider calls", async () => {
  const response = await fetch("https://gulp.rsvp/api/extract", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: "https://example.com", extra: "x".repeat(65536) }) });
  assert.equal(response.status, 413);
});
test("Worker rejects a text field masquerading as an uploaded File", async () => {
  const body = new FormData(); body.append("file", "not a File object");
  const response = await fetch("https://gulp.rsvp/api/summarize", { method: "POST", headers: { Origin: "https://gulp.rsvp" }, body });
  assert.equal(response.status, 400);
});


test("Worker rejects files beyond the existing 20 MiB limit", async () => {
  const body = new FormData(); body.append("file", new Blob([new Uint8Array(20 * 1024 * 1024 + 1)], { type: "text/plain" }), "oversize.txt");
  const response = await fetch("https://gulp.rsvp/api/summarize", { method: "POST", headers: { Origin: "https://gulp.rsvp" }, body });
  assert.equal(response.status, 413);
});
