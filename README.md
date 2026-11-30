# Gulp

Gulp is a minimal rapid serial visual presentation (RSVP) speed reader. Paste text to read one word at a time, with a highlighted pivot letter, playback controls, adjustable speed, and a saved reading position.

## Repository layout

- **`web-svelte/`**: the active Gulp app: Svelte 5, SvelteKit 2, TypeScript, Tailwind CSS 4, Vite 7, Cloudflare Workers.
- The root package contains styling dependencies only, not application scripts or an npm workspace.

## Requirements and setup

Use Node.js **22.18 or newer** (tests use native TypeScript stripping) and Bun **1.4.5** for the committed lockfile. Cloudflare deployment uses Wrangler; its version and the SvelteKit-compatible Cloudflare adapter are pinned in the app dependency graph.

```sh
git clone https://github.com/asomervell/gulp.git
cd gulp/web-svelte
cp .dev.vars.example .dev.vars
bun install --frozen-lockfile
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

If Bun is unavailable, the alternative installation command is:

```sh
npm exec --yes --package=bun@1.4.5 -- bun install --frozen-lockfile
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Type text and press Enter, or paste to start automatically. Shift+Enter inserts a newline. Plain-text reading needs no provider keys or database. Text, speed and reading position are saved in unencrypted localStorage in this browser.

For a preview of the built Worker, using Cloudflare's local runtime:

```sh
npm run build
npm run preview -- --ip 127.0.0.1 --port 8787
```

Open [http://127.0.0.1:8787](http://127.0.0.1:8787). `node build/index.js` and the former Railway/Node configuration are no longer deployment entry points.

## Reader controls

| Control | Action |
| --- | --- |
| Pause / Start or Space | Pause / resume |
| Restart | Return to the first word |
| Left / Right | Move one word |
| Shift+Left / Shift+Right | Move ten words |
| Up / Down | Change speed by 25 WPM |
| Slider | Set 100–900 WPM |
| Back or Escape | Return to input |

Keyboard speed changes allow 50–2000 WPM. The default is 450 WPM; restored speed is capped at 900. Changes save after 500 ms of inactivity. Wait briefly before reloading, then use Resume reading to restore the paused session.

## URL and file services

Configure local values in ignored `web-svelte/.dev.vars`. Use **Cloudflare secret bindings** in production; the server reads them from `event.platform.env` at request time.

| Secret | Feature |
| --- | --- |
| `FIRECRAWL_API_KEY` | URL extraction |
| `OPENAI_API_KEY` | URL cleanup, document, text-file and image processing |

URL extraction requires Firecrawl and OpenAI. OpenAI also cleans and condenses extracted URL text. File processing requires OpenAI. Missing keys return clear 503 responses while the reader remains available. Never put keys in browser code, public variables, Git, or `wrangler.jsonc`. A copied `.env` does not configure production Worker secrets.

URL and upload workflows send content to the configured providers and may incur usage charges. OpenAI uses `gpt-6-luna` with reasoning disabled for URL, text, document and image processing. The former GPT-4.1 nano model is retired; do not restore that model ID. Provider account access, quotas, available models and file-format support must be verified with actual credentials. PDF and DOCX use Responses file inputs with storage disabled; URL/text and image requests use Chat Completions. Real document extraction still depends on valid content and available account credits.

Drop one file onto the input screen. The server retains PDF, DOCX, common text-format and PNG/JPEG/GIF/WebP input paths. Individual files must be **20 MiB or smaller**. Multipart requests are capped at **50 MiB** while streaming, including requests with no Content-Length; URL JSON bodies are capped at **64 KiB**. A filename/MIME whitelist is not a guarantee of provider support or content safety. Legacy `.doc` is rejected; convert it first. The old Node `BODY_SIZE_LIMIT` variable is not used by Workers.

## Checks and tests

```sh
npm run check
npm run build
npm test
```

`check` runs Svelte/TypeScript diagnostics. `build` emits the Worker and static assets under `.svelte-kit/cloudflare`. `test` dry-runs Wrangler packaging and runs Node's test runner plus Miniflare against that actual packaged Worker. Rebuild after source changes. Tests do not deploy or read `.env`/`.dev.vars`.

Coverage includes page/API validation, social metadata/PNG, CSRF form rejection, native rate-limit bindings, forged forwarding-header and encoded-route regressions, failing/missing protection bindings, streamed body limits, and provider payloads using intercepted dummy requests. Text, PDF, DOCX and image request wiring are checked inside the Worker runtime, including a 19 MiB PDF fixture and rejection above the 20 MiB file cap. This verifies integration mechanics, not provider credentials, document extraction quality, maximum concurrent uploads, or real provider support for each format.

For browser checks, enter a paragraph, confirm advancement and controls, wait at least 500 ms, reload and restore the session. Back should focus the input again.

## Rate limits and security boundary

The hook uses **SvelteKit's resolved route ID** so encoded path aliases cannot skip API protection. Client identity comes from the Cloudflare adapter's `getClientAddress()`, backed by Cloudflare's ingress-supplied address; caller-provided X-Forwarded-For/X-Real-IP are not used as identities.

`wrangler.jsonc` declares native rate-limit bindings for:

- 10 API requests per client per 60 seconds, shared across API endpoints.
- 30 dynamic non-API requests per client per 60 seconds. Static assets are served separately.
- 100 provider-route POST requests per 60 seconds under a shared service key.

Health checks do not consume these budgets. Limits return 429 with Retry-After; missing bindings, failed checks or missing client address return 503 before endpoint processing. Protection does not fall back to a per-process Map.

Cloudflare's native counters are **approximate and local to each Cloudflare location**. The shared provider guard is an overload control, not a strict worldwide usage or spending cap. Set provider account spending limits, and use a Durable Object/shared quota if a strict global budget is needed. Same-zone Worker forwarding must preserve the trusted client-address boundary. See [Cloudflare's rate-limit documentation](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/).

See [the app security notes](web-svelte/SECURITY.md) for persistence, resource limits and deployment responsibilities.

## Deploy to Cloudflare Workers

The configuration uses `@sveltejs/adapter-cloudflare`, the `nodejs_compat` flag for SDK/Buffer compatibility, an `ASSETS` binding, native rate-limit bindings, and a zone route for `gulp.rsvp/*`. The account must control the domain's active Cloudflare zone.

First verify the package locally:

```sh
npm run check
npm run deploy:check
npm test
```

Sign into the intended Cloudflare account:

```sh
npx wrangler login
npx wrangler whoami
```

Deploy the reviewed build:

```sh
npm run deploy
```

Configure each service secret without putting values in the command line or Git:

```sh
npx wrangler secret put FIRECRAWL_API_KEY
npx wrangler secret put OPENAI_API_KEY
```

Each command prompts privately for its value. Confirm the Worker has both secrets before declaring URL/file services operational. Wrangler can deploy without service keys, but those features will return 503 until configured.

Production uses the `gulp.rsvp/*` Worker route over a proxied apex A record (`192.0.2.1`, a reserved documentation address). The Worker serves all requests and static assets; it does not fetch that placeholder as an origin. This removes the former Railway DNS target. Keep the record proxied and the Worker route in place. Cloudflare Always Use HTTPS is enabled for this zone. Inspect existing records first and do not change unrelated mail or other-host records. If the domain is in another account, transfer/delegate it appropriately before switching traffic. A `workers.dev` address is also enabled for diagnostics. Use the Cloudflare dashboard/Workers Builds with `web-svelte` as the repository root if adding automatic builds; this repo does not yet contain an authenticated CI deployment workflow.

After deployment check both the page and the health/image responses:

```sh
curl --fail https://gulp.rsvp/api/health
curl --fail -I https://gulp.rsvp/og-image.png
```

A healthy response alone does not test secrets. With real credentials, verify an accessible public URL, a small supported document, and an image through the UI. Check the live rate limiter without invoking providers using invalid inputs, then allow its minute window to expire.

## Social sharing

Open Graph and X `summary_large_image` metadata is present in initial server HTML. The social image is `web-svelte/static/social/gulp-card-v2.png`, a 1200 × 600 PNG (~31 KB), with an absolute URL of `https://gulp.rsvp/social/gulp-card-v2.png` and descriptive alt text. `robots.txt` allows crawling.

Both `og:image` and `twitter:image` point to the versioned image URL, with `og:image:secure_url` explicitly set. The original `/og-image.png` remains available for older shares. X needs public 200 responses for the page and image. When replacing the artwork, use a new filename and update both tags so old image URLs remain stable. Live Twitterbot requests verify the HTML metadata and PNG responses; they do not prove X has refreshed its cached card. If a new post still shows an older preview, try the fresh page URL `https://gulp.rsvp/?card=v2` in the X composer without posting.

## Troubleshooting

- Missing script: run commands inside `web-svelte`, not the root.
- Missing package/engine errors: use Node 22.18+ and the locked Bun installation. Do not use the latest Cloudflare adapter blindly: the selected 7.x adapter matches this SvelteKit 2 app.
- Provider 503: configure the corresponding Worker secrets; local `.dev.vars` values do not deploy automatically. If the message mentions OpenAI availability, check API credits, model access and usage limits in the provider account. A valid API key alone does not provide credits. URL processing falls back to basic Markdown cleanup if its OpenAI step fails; file processing needs a successful OpenAI response.
- Protection 503: ensure all three native rate-limit bindings exist in the active configuration. Check Cloudflare client-address transforms; protection deliberately fails closed.
- 429: follow Retry-After. Health checks remain available. The native API does not expose an exact remaining-count header.
- Upload 413: keep the selected file under 20 MiB and the whole request under 50 MiB. Increasing a Node environment variable has no effect here.
- URL 502: check Firecrawl access, credentials and quota; try a public article or paste the text. Private/local literal URLs are rejected.
- Cross-origin form 403: use the actual Worker/custom-domain URL consistently. CSRF checks remain enabled.
- Domain still shows the previous host: confirm the `gulp.rsvp/*` Worker route, proxied apex DNS record, active zone/account and HTTPS certificate status.
- Separate Browserslist age notice: the pinned graph has old browser-support data; Svelte diagnostics nevertheless report 0 errors and 0 warnings.

## Execution record

The Workers migration was verified locally on November 30, 2026 with Node 26.13.1 and test execution also on Node 22.23.5: diagnostics reported 0 errors/0 warnings, the Cloudflare adapter build and Wrangler dry-run packaging succeeded, and 34 tests passed. Those initial provider checks used intercepted fixtures. The prior source's forwarding-header bypass was reproduced before the fix; its regression is blocked in the actual packaged Worker. Production was subsequently deployed to the Somervell Cloudflare account: `https://gulp.rsvp/` and `https://gulp-rsvp.somervell.workers.dev/` return the app, the health endpoint returns 200, and the social PNG returns 200. Browser playback, pause, speed adjustment and saved-session recovery passed on the public domain. A bounded live check with connection reuse observed 429 responses despite changing forwarding headers; requests spread across different Cloudflare locations have independent approximate budgets.

The follow-up OpenAI-only change removed the Groq dependency and key requirement. Both production secrets (`FIRECRAWL_API_KEY` and `OPENAI_API_KEY`) are present. The previous `gpt-4.1-nano` returned a retirement error, so all processing now uses `gpt-6-luna` with reasoning disabled; PDF/DOCX use the Responses API and canonical document MIME types. Diagnostics report 0 errors/0 warnings, the build and packaging pass, and all 35 tests pass on Node 26.13.1 and Node 22.23.5, including provider-quota error handling. Live Firecrawl extraction of the IANA example-domain page returns readable text and browser playback works without console errors. OpenAI returns `429` with “no credits remaining” for the configured account, so the URL result uses fallback cleanup and successful live AI text/image/document processing is not yet verified. Add OpenAI API credits, then retry these flows; the revised upload endpoint reports an actionable 503 instead of a generic internal error.

## License

Gulp is open source under the [MIT License](LICENSE), copyright 2026 Andrew Somervell. You can use, modify and redistribute it, including commercially, subject to the license terms.

The bundled Geist Mono font and installed dependencies retain their own licenses; see [third-party notices](THIRD_PARTY_NOTICES.md). The unused proprietary Catalyst demo was removed from the current tree and is not included in this MIT grant.
