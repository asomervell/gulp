# Gulp

Gulp is a minimal rapid serial visual presentation (RSVP) speed reader. Paste text to read it one word at a time, with a highlighted pivot letter, playback controls, adjustable speed, and a saved reading position in your browser.

## Repository layout

- **`web-svelte/`**: the Gulp application (Svelte 5, SvelteKit 2, TypeScript, Tailwind CSS 4, Vite 7). Run the commands below here.
- `web/`: an earlier Next.js Catalyst demo, not the Gulp reader.
- The root `package.json` contains styling dependencies only; it has no app scripts and is not an npm workspace.

## Requirements

- Node.js **22.12 or newer** in the 22.x line, or a newer Node release supported by Vite 7.
- Bun for installation using the committed `web-svelte/bun.lock`. Bun 1.4.5 was used for verification.
- No API keys are needed to build, run, or read pasted plain text.

## Quick start

```sh
git clone https://github.com/asomervell/gulp.git
cd gulp/web-svelte
cp .env.example .env
bun install --frozen-lockfile
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Type a paragraph and press **Enter**, or paste text to start automatically. After a short countdown, words appear in the reader. **Shift+Enter** inserts a newline while entering text.

If Bun is not installed but npm is available, the verified alternative installation command is:

```sh
npm exec --yes --package=bun@1.4.5 -- bun install --frozen-lockfile
```

Install inside `web-svelte`, not the repository root. npm is used below to run scripts; `bun run <script>` is also available. Installing with `npm install` does not use the committed Bun lockfile and may resolve different dependency versions.

## Reader controls

| Control | Action |
| --- | --- |
| Pause / Start, or Space | Pause or resume playback |
| Restart | Return to the first word |
| Left / Right | Move one word backward / forward |
| Shift+Left / Shift+Right | Move ten words |
| Up / Down | Change speed by 25 words per minute |
| Speed slider | Choose 100–900 words per minute |
| Back, or Escape | Return to the input screen |

Keyboard speed changes currently allow 50–2000 WPM; the slider uses the narrower range above. A new session defaults to 450 WPM. The last text, position, and speed are saved in this browser's local storage. Reload and select **Resume reading** to return to the saved position, paused. Changes are saved after a 500 ms debounce; wait briefly before reloading. Restored speed is capped at 900 WPM.

## Optional URL and file services

Edit `web-svelte/.env` locally:

| Variable | Used for |
| --- | --- |
| `FIRECRAWL_API_KEY` | Scraping a pasted HTTP(S) URL |
| `GROQ_API_KEY` | Cleaning and condensing extracted URL text |
| `OPENAI_API_KEY` | Processing dropped documents and images, including text files |
| `BODY_SIZE_LIMIT=52428800` | Node server request limit of 50 MiB, including upload overhead |

URL extraction requires Firecrawl and Groq keys. File processing requires an OpenAI key. Missing configuration returns an actionable **503** response; plain-text reading remains available. Keys are read on the server at runtime. Restart after changing environment variables. Do not commit `.env` or put keys in `PUBLIC_` variables.

Pasted plain text is processed in the browser. URL and file workflows send content to the configured third-party services and may incur their usage charges. The URL pipeline currently uses `llama-3.3-70b-versatile`; file processing uses `gpt-4.1-mini` or `gpt-4.1-nano`. Account access, model availability, and provider support for each document format must be verified with real credentials.

Drop one file onto the input screen to process it. The server accepts PDF, DOCX, common text formats, and PNG/JPEG/GIF/WebP extensions, with a **20 MiB per-file** limit. Legacy `.doc` files are rejected by the server despite being accepted by the frontend filter; convert them first. Accepted extensions do not guarantee provider support or successful extraction. The 50 MiB request limit does not raise the 20 MiB file limit.

## Check, build, and test

Run from `web-svelte`:

```sh
npm run check
npm run build
npm test
```

`check` runs Svelte and TypeScript diagnostics. `build` produces the Node server in `build/`. `test` uses Node's built-in test runner, starts the existing production build on a temporary loopback port, and stops it afterward. Rebuild after source changes before running tests.

The twelve smoke tests cover the rendered page, health response and a response header, malformed JSON, missing/private URLs, empty/unsupported uploads, clear missing-key errors, server-rendered social metadata, the social PNG, and cross-origin multipart rejection. Tests deliberately clear provider keys in the child server and make no external service calls. They do not automate browser playback or verify live extraction/summarization.

For browser verification: enter a paragraph, confirm word advancement, pause, change speed, step between words, restart, then wait at least 500 ms and reload. Select Resume reading and confirm the position and speed return.

## Run the production server locally

```sh
npm run build
HOST=127.0.0.1 PORT=3000 ORIGIN=http://127.0.0.1:3000 node --env-file=.env build/index.js
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). The command above uses macOS/Linux environment syntax. Node does not automatically load `.env`; `--env-file=.env` loads the copied file, including the upload limit. In a hosted environment, inject variables through the host instead and run `node build/index.js`. Set `ORIGIN` to the actual public scheme and hostname. `HOST` and `PORT` control the listen address; bind to `0.0.0.0` only when access from other machines is intended.

For Vite's local production preview instead:

```sh
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

This is a local preview server; use the Node adapter output for deployment. The repository includes `web-svelte/railpack.json` with Bun install/build steps, `node build/index.js`, and the 50 MiB body setting. Configure a host to use **`web-svelte` as its project root**.

Health check (use the port of your running server):

```sh
curl --fail http://127.0.0.1:3000/api/health
```

Expected shape: `{"status":"ok","timestamp":"..."}`. Health checks do not validate provider credentials.

## Troubleshooting

- **Missing script / wrong app:** change into `web-svelte`. The root has no dev/build scripts and `web` is the older demo.
- **Old Node / engine errors:** use a supported Node version as listed above. `.npmrc` enables strict engine checks.
- **503 from extraction or uploads:** configure the relevant keys above and restart. Pasting text works without them.
- **502 extracting a URL:** Firecrawl may be unable to access the page, or its credentials/quota may be invalid. Try accessible article text or paste it directly. Private/local URLs are rejected with 400.
- **413 on upload:** files must fit the 20 MiB application limit. Also set `BODY_SIZE_LIMIT=52428800` on the running Node process; without it the adapter defaults to 512 KiB.
- **429 while testing:** the current in-memory limiter allows 30 general requests and 10 API requests per minute per reported IP. Health checks share the API budget. Wait for `Retry-After`; restarting a local server clears its counters. This can also affect repeated page loads or tests sharing an IP.
- **403 on form submissions behind a proxy:** set `ORIGIN` to the public URL and preserve the correct origin through the proxy.
- **Port in use:** choose a different `--port` for Vite, or `PORT` for the Node server, and open that matching URL. Update `ORIGIN` as well for the Node server.
- **Browser support data notice:** the locked dependency graph emits a stale Browserslist dataset notice. This is separate from Svelte diagnostics, which now report 0 errors and 0 warnings.

## Social sharing

The home page sends Open Graph and X card metadata in the initial server-rendered HTML, so crawlers do not need to execute JavaScript. The image is `web-svelte/static/og-image.png`, a 1200 × 600 PNG (about 31 KB), referenced with the absolute URL `https://gulp.rsvp/og-image.png`. It matches the reader's dark theme and pivot-letter treatment. The card type is `summary_large_image`, and both Open Graph and X image alt text are included.

Deploy the updated application before testing a real post. Both `https://gulp.rsvp/` and the image URL must return public 200 responses without a login or bot challenge. `robots.txt` allows crawling. Tests validate the local production HTML and image response; they do not prove X has fetched or refreshed its cached card. During the November 30 verification, the live domain returned a Railway fallback 404, so its card was not live-verified.

## GitHub Pages suitability

[GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) serves static HTML, CSS, and JavaScript and [supports custom domains](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/about-custom-domains-and-github-pages), including an apex domain such as `gulp.rsvp`.

| Feature | Can run entirely on GitHub Pages? |
| --- | --- |
| Pasted text, playback controls, speed, local saved sessions | Yes |
| Social metadata and the PNG image | Yes, with prerendered HTML |
| Current URL extraction and document/image summarization | No; these call server routes holding private provider keys |

The current app uses `adapter-node` and cannot be published to Pages as-is. A reader-only edition could use [SvelteKit's static adapter](https://svelte.dev/docs/kit/adapter-static), prerender the home page, and remove or replace the server-backed URL/file actions. Plain-text file reading could also be implemented in the browser. Keeping the current AI services would require a separately hosted backend and its abuse controls; never ship provider keys in browser code.

A migration would also need a Pages build/deploy workflow, domain verification/DNS/HTTPS configuration, and review of assets/base paths. This change does not move hosting or modify DNS. The Node hook's security headers/rate controls do not execute on a static host, so a static edition must assess the resulting policy rather than assuming those headers survive.

## Verified execution

On November 30, 2026, starting from commit `fe6e6ba` and with the missing-key startup fix in this change:

- Frozen Bun installation succeeded (142 packages; Bun 1.4.5).
- `npm run check` completed with **0 errors and 0 warnings**.
- `npm run build` succeeded with empty provider keys on Node 26.13.1.
- All **12 smoke tests passed** on Node 26.13.1 and Node 22.23.5.
- Browser checks passed for plain-text playback, pause, stepping, speed adjustment, restart, saved-session recovery, and focus after returning to input. Social metadata/PNG responses and cross-origin multipart rejection passed production smoke tests.
- Live provider extraction and document processing were **not tested** because no service credentials were configured.

The original production build failed at module initialization with a missing Firecrawl key. API clients now initialize only when their configured endpoint is requested, so a credential-free build and plain-text reader work normally.
