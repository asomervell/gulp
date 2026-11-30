import assert from "node:assert/strict";
import { test } from "node:test";
import { handle } from "../src/hooks.server.ts";

function counter(limit) {
  const counts = new Map();
  return {
    async limit({ key }) {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return { success: count <= limit };
    },
  };
}
function environment(apiLimit = 10, providerLimit = 100) {
  return { API_RATE_LIMITER: counter(apiLimit), GENERAL_RATE_LIMITER: counter(30), PROVIDER_RATE_LIMITER: counter(providerLimit) };
}
function invoke(env, { address = "198.51.100.10", path = "/api/extract", headers = {}, addressError = false, method = "POST" } = {}) {
  const request = new Request(`https://gulp.rsvp${path}`, { method, headers });
  return handle({
    event: { request, url: new URL(request.url), route: { id: path }, platform: env ? { env } : undefined,
      getClientAddress() { if (addressError) throw new Error("unknown peer"); return address; } },
    resolve: async () => new Response("legitimate response"),
  });
}

test("forged forwarding-header variants cannot reset one client's API budget", async () => {
  const env = environment();
  for (let i = 0; i < 10; i++) {
    assert.equal((await invoke(env, { headers: {
      "X-Forwarded-For": `fake-${i}, 10.0.0.${i}`,
      "X-Real-IP": `203.0.113.${i}`,
      "Forwarded": `for=192.0.2.${i}`,
    } })).status, 200);
  }
  const blocked = await invoke(env, { headers: { "X-Forwarded-For": "brand-new", "X-Real-IP": "another-new-value" } });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get("retry-after"), "60");
  assert.equal(blocked.headers.get("x-content-type-options"), "nosniff");
});

test("a second trusted peer still has its own legitimate budget", async () => {
  const env = environment(1);
  assert.equal((await invoke(env)).status, 200);
  assert.equal((await invoke(env)).status, 429);
  assert.equal((await invoke(env, { address: "2001:db8::2" })).status, 200);
});

test("URL and upload routes share the client API budget", async () => {
  const env = environment(1);
  assert.equal((await invoke(env)).status, 200);
  assert.equal((await invoke(env, { path: "/api/summarize" })).status, 429);
});

test("shared provider guard blocks usage across different peers", async () => {
  const env = environment(10, 1);
  assert.equal((await invoke(env)).status, 200);
  assert.equal((await invoke(env, { address: "2001:db8::2", path: "/api/summarize" })).status, 429);
});

test("missing/failing bindings or unknown peer fail closed", async () => {
  assert.equal((await invoke(undefined)).status, 503);
  assert.equal((await invoke(environment(), { address: "" })).status, 503);
  assert.equal((await invoke(environment(), { addressError: true })).status, 503);
  const env = environment();
  env.API_RATE_LIMITER.limit = async () => { throw new Error("binding failed"); };
  assert.equal((await invoke(env)).status, 503);
});

test("health probes do not consume visitor or provider budgets", async () => {
  const env = environment(1, 1);
  for (let i = 0; i < 15; i++) assert.equal((await invoke(env, { path: "/api/health", method: "GET" })).status, 200);
  assert.equal((await invoke(env)).status, 200);
});
