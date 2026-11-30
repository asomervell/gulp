import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createWorker } from "./helpers/worker.mjs";

let app;
let fetch;
const baseUrl = "https://gulp.rsvp";
before(async () => {
  const created = await createWorker();
  app = created.worker;
  fetch = created.fetch;
});
after(async () => { await app?.dispose(); });

function extract(body) {
  return fetch(`${baseUrl}/api/extract`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body,
  });
}

function upload(name, content) {
  const body = new FormData();
  body.append("file", new Blob([content], { type: "text/plain" }), name);
  return fetch(`${baseUrl}/api/summarize`, {
    method: "POST", headers: { Origin: baseUrl }, body,
  });
}

test("production page renders without API keys", async () => {
  const response = await fetch(baseUrl);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Paste any URL, text, or drop a file/);
});

test("health endpoint and response headers work", async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "ok");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
});

test("malformed JSON is rejected", async () => {
  assert.equal((await extract("{")).status, 400);
});

test("missing URL is rejected", async () => {
  assert.equal((await extract("{}")).status, 400);
});

test("private URL is rejected before checking service configuration", async () => {
  assert.equal((await extract(JSON.stringify({ url: "http://localhost" }))).status, 400);
});

test("unconfigured URL extraction returns an actionable 503", async () => {
  const response = await extract(JSON.stringify({ url: "https://example.com" }));
  assert.equal(response.status, 503);
  assert.match((await response.json()).message, /FIRECRAWL_API_KEY and OPENAI_API_KEY/);
});

test("empty file is rejected", async () => {
  assert.equal((await upload("empty.txt", "")).status, 400);
});

test("unsupported file extension is rejected", async () => {
  assert.equal((await upload("program.exe", "not executable")).status, 415);
});

test("unconfigured file processing returns an actionable 503", async () => {
  const response = await upload("sample.txt", "A sample document for the local smoke test.");
  assert.equal(response.status, 503);
  assert.match((await response.json()).message, /OPENAI_API_KEY/);
});

test("social crawlers receive complete metadata without JavaScript", async () => {
  const response = await fetch(baseUrl, { headers: { "User-Agent": "Twitterbot/1.0" } });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /property="og:image" content="https:\/\/gulp\.rsvp\/social\/gulp-card-v2\.png"/);
  assert.match(html, /property="og:image:secure_url" content="https:\/\/gulp\.rsvp\/social\/gulp-card-v2\.png"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.match(html, /name="twitter:image" content="https:\/\/gulp\.rsvp\/social\/gulp-card-v2\.png"/);
  assert.match(html, /property="og:image:alt" content="[^"]+"/);
  const robots = await fetch(`${baseUrl}/robots.txt`);
  assert.equal(robots.status, 200);
  assert.doesNotMatch(await robots.text(), /Disallow:\s*\/\s*$/m);
});

test("social image is served as a compact 1200 by 600 PNG", async () => {
  const response = await fetch(`${baseUrl}/social/gulp-card-v2.png`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /image\/png/);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.deepEqual(bytes.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  assert.equal(bytes.readUInt32BE(16), 1200);
  assert.equal(bytes.readUInt32BE(20), 600);
  assert.ok(bytes.length < 5 * 1024 * 1024);
});

test("cross-origin multipart submissions remain forbidden", async () => {
  const body = new FormData();
  body.append("file", new Blob(["A sample document."], { type: "text/plain" }), "sample.txt");
  const response = await fetch(`${baseUrl}/api/summarize`, {
    method: "POST", headers: { Origin: "https://untrusted.example" }, body,
  });
  assert.equal(response.status, 403);
});
