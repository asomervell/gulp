import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Response as WorkerResponse } from "miniflare";
import { createWorker } from "./helpers/worker.mjs";

let app;
let fetch;
const calls = [];
const content = "This is a readable article summary returned by the offline provider fixture for speed reading.";
const json = (body) => new WorkerResponse(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });

before(async () => {
  const created = await createWorker({
    bindings: { FIRECRAWL_API_KEY: "test-firecrawl", OPENAI_API_KEY: "test-openai" },
    outboundService: async (request) => {
      const url = new URL(request.url);
      const body = await request.json();
      calls.push({ host: url.host, path: url.pathname, body });
      if (url.host === "api.firecrawl.dev" && url.pathname === "/v2/scrape") {
        assert.equal(body.url, "https://example.com/article");
        return json({ success: true, data: { markdown: "# Article\n\n" + content, metadata: { title: "Test article" } } });
      }
      if (url.host === "api.openai.com" && url.pathname === "/v1/chat/completions") {
        assert.equal(body.model, "gpt-6-luna");
        assert.equal(body.reasoning_effort, "none");
        assert.ok(body.max_completion_tokens > 0);
        assert.equal(body.max_tokens, undefined);
        if (body.messages[1].content === "Fixture: provider quota exhausted") {
          return new WorkerResponse(JSON.stringify({ error: { message: "Private provider diagnostic", type: "insufficient_quota", code: "insufficient_quota" } }), { status: 429, headers: { "Content-Type": "application/json" } });
        }
        return json({ choices: [{ message: { content } }] });
      }
      if (url.host === "api.openai.com" && url.pathname === "/v1/responses") {
        assert.equal(body.model, "gpt-6-luna");
        assert.deepEqual(body.reasoning, { effort: "none" });
        assert.equal(body.store, false);
        assert.equal(body.max_output_tokens, 8000);
        return json({ object: "response", output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: content, annotations: [] }] }] });
      }
      throw new Error(`Unexpected outbound request: ${url.origin}${url.pathname}`);
    },
  });
  app = created.worker;
  fetch = created.fetch;
});
after(async () => { await app?.dispose(); });

async function upload(filename, mimeType, bytes) {
  const body = new FormData();
  body.append("file", new Blob([bytes], { type: mimeType }), filename);
  const response = await fetch("https://gulp.rsvp/api/summarize", { method: "POST", headers: { Origin: "https://gulp.rsvp" }, body });
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal((await response.json()).text, content);
  return calls.at(-1).body;
}

test("Worker URL flow calls Firecrawl then OpenAI using only the two required runtime keys", async () => {
  const response = await fetch("https://gulp.rsvp/api/extract", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: "https://example.com/article" }),
  });
  assert.equal(response.status, 200, await response.clone().text());
  const result = await response.json();
  assert.equal(result.text, content);
  assert.equal(result.title, "Test article");
  assert.equal(result.sourceUrl, "https://example.com/article");
  assert.equal(calls.at(-1).body.model, "gpt-6-luna");
  assert.deepEqual(calls.map((call) => call.host), ["api.firecrawl.dev", "api.openai.com"]);
});

test("Worker text uploads reach the OpenAI text model", async () => {
  const body = await upload("article.txt", "text/plain", "A readable document uploaded for an offline Worker integration test.");
  assert.equal(body.model, "gpt-6-luna");
  assert.match(body.messages[1].content, /readable document/);
});

test("Worker PDF uploads use Responses file inputs", async () => {
  const body = await upload("sample.pdf", "application/pdf", "%PDF-1.4\nOffline payload fixture\n%%EOF");
  assert.equal(body.model, "gpt-6-luna");
  assert.match(body.input[1].content[0].file_data, /^data:application\/pdf;base64,/);
});

test("Worker DOCX uploads use the supported Responses document API", async () => {
  const body = await upload("sample.docx", "application/octet-stream", new Uint8Array([80,75,3,4]));
  assert.equal(body.input[1].content[0].filename, "sample.docx");
  assert.match(body.input[1].content[0].file_data, /^data:application\/vnd\.openxmlformats-officedocument/);
});

test("Worker image uploads reach the vision payload", async () => {
  const bytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFOkAAAAASUVORK5CYII=", "base64");
  const body = await upload("sample.png", "image/png", bytes);
  assert.equal(body.model, "gpt-6-luna");
  assert.match(body.messages[1].content[0].image_url.url, /^data:image\/png;base64,/);
});


test("Worker preserves near-limit PDF uploads in its runtime", async () => {
  const body = await upload("large.pdf", "application/pdf", new Uint8Array(19 * 1024 * 1024).fill(65));
  const encoded = body.input[1].content[0].file_data.split(",")[1];
  assert.equal(Buffer.from(encoded, "base64").byteLength, 19 * 1024 * 1024);
});

test("Worker reports unavailable OpenAI credits without exposing upstream details", async () => {
  const body = new FormData();
  body.append("file", new Blob(["Fixture: provider quota exhausted"], { type: "text/plain" }), "quota.txt");
  const response = await fetch("https://gulp.rsvp/api/summarize", { method: "POST", headers: { Origin: "https://gulp.rsvp" }, body });
  assert.equal(response.status, 503);
  const result = await response.json();
  assert.match(result.message, /API credits/);
  assert.doesNotMatch(result.message, /Private provider diagnostic/);
});
