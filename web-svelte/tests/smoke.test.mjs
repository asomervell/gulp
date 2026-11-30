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
