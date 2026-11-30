import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

export async function createWorker({ bindings = {}, outboundService, rateLimits = {} } = {}) {
  const config = JSON.parse(await readFile("wrangler.jsonc", "utf8"));
  const options = convertV4MiniflareOptions({
    modules: true,
    scriptPath: resolve(".wrangler/test-bundle/_worker.js"),
    compatibilityDate: config.compatibility_date,
    compatibilityFlags: config.compatibility_flags,
    assets: { ...config.assets, directory: resolve(config.assets.directory) },
    ratelimits: { ...Object.fromEntries(config.ratelimits.map(({ name, ...settings }) => [name, settings])), ...rateLimits },
    // Never read .env/.dev.vars or real credentials in tests.
    bindings: { FIRECRAWL_API_KEY: "", GROQ_API_KEY: "", OPENAI_API_KEY: "", ...bindings },
    outboundService: outboundService ?? (() => { throw new Error("Unexpected external request in offline test"); }),
  });
  // Explicitly model the user Worker alongside static assets in Miniflare 5.
  options.workers[0].config.assets.hasUserWorker = true;
  const worker = new Miniflare(options);
  const fetch = async (input, init = {}) => {
    const request = new Request(input, init);
    const headers = new Headers(request.headers);
    headers.set("CF-Connecting-IP", "198.51.100.10"); // Emulate the trusted edge, not browser input.
    const body = ["GET", "HEAD"].includes(request.method) ? undefined : new Uint8Array(await request.arrayBuffer());
    return worker.dispatchFetch(request.url, { method: request.method, headers, body });
  };
  return { worker, fetch };
}
