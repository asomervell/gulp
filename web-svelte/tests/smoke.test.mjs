import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { after, before, test } from "node:test";

let app;
let baseUrl;
let output = "";

before(async () => {
  // Reserve a free local port before starting the built Node server.
  const reservation = createServer();
  reservation.listen(0, "127.0.0.1");
  await once(reservation, "listening");
  const port = reservation.address().port;
  await new Promise((resolve) => reservation.close(resolve));
  baseUrl = `http://127.0.0.1:${port}`;
  app = spawn(process.execPath, ["build/index.js"], {
    env: {
      ...process.env,
      HOST: "127.0.0.1", PORT: String(port), ORIGIN: baseUrl,
      FIRECRAWL_API_KEY: "", GROQ_API_KEY: "", OPENAI_API_KEY: "",
      BODY_SIZE_LIMIT: "52428800",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  app.stdout.on("data", (chunk) => { output += chunk; });
  app.stderr.on("data", (chunk) => { output += chunk; });
  // Wait on the listening message so readiness does not consume API rate limits.
  const deadline = Date.now() + 10000;
  while (!output.includes("Listening on")) {
    assert.equal(app.exitCode, null, output);
    assert.ok(Date.now() < deadline, `Server did not start: ${output}`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
});

after(async () => {
  if (app && app.exitCode === null) {
    const exited = once(app, "exit");
    app.kill("SIGTERM");
    const fallback = setTimeout(() => app.kill("SIGKILL"), 2000);
    await exited;
    clearTimeout(fallback);
  }
});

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
  assert.match((await response.json()).message, /FIRECRAWL_API_KEY and GROQ_API_KEY/);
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
  assert.match(html, /property="og:image" content="https:\/\/gulp\.rsvp\/og-image\.png"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.match(html, /name="twitter:image" content="https:\/\/gulp\.rsvp\/og-image\.png"/);
  assert.match(html, /property="og:image:alt" content="[^"]+"/);
  const robots = await fetch(`${baseUrl}/robots.txt`);
  assert.equal(robots.status, 200);
  assert.doesNotMatch(await robots.text(), /Disallow:\s*\/\s*$/m);
});

test("social image is served as a compact 1200 by 600 PNG", async () => {
  const response = await fetch(`${baseUrl}/og-image.png`);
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
