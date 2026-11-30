# Gulp security notes

The active app runs on Cloudflare Workers. These notes describe implemented controls and their limits, not a security certification.

## Provider authority and browser data

Pasted text is tokenized in the browser and rendered using escaped Svelte text interpolation. The current text, position and speed are saved in unencrypted localStorage under `rsvp-state`. Someone using the same browser profile, or code running on the same origin, may read it. Clear site data to remove it.

URL/file services send content to Firecrawl, Groq and OpenAI using private Worker secret bindings read from `event.platform.env`. The endpoints are anonymous. Configure provider account spending caps and monitor usage. Runtime secret values must never be committed, bundled into browser code or put in public variables. Local `.dev.vars` is ignored by Git and is not production configuration.

## Rate limiting

SvelteKit's resolved `event.route.id` determines the API/provider guard, including encoded URL aliases. Client identity is obtained through the Cloudflare adapter, not the incoming X-Forwarded-For or X-Real-IP headers. Production must use genuine Cloudflare ingress; same-zone Workers/proxies must not rewrite the trusted address with user input.

Cloudflare native bindings enforce approximate 60-second budgets: 10 API requests per client, 30 dynamic general requests per client, and a shared 100 provider-route POST requests. Health checks are exempt; static assets have separate serving. Protection failures or missing bindings/address fail closed with 503. Rate rejections return 429 and Retry-After. The native API does not expose an exact remaining-count value.

These counters apply separately per Cloudflare location and may exceed the threshold during synchronization. The shared provider guard is not a strict global cost cap or an authentication system. Use provider spending limits and a shared durable quota when stronger guarantees are required. A process-local Map is no longer used.

## Requests, uploads and URLs

Both API parsers count actual bytes while consuming their request streams. URL JSON has a 64 KiB cap; multipart requests have a 50 MiB cap. A selected upload must additionally be 20 MiB or smaller. Content-Length is an early rejection hint, not the only enforcement. The old Node BODY_SIZE_LIMIT is not a Worker control.

The server validates extension/MIME against accepted document/text/image types and sanitizes filenames. These are input checks, not malware scanning or proof of provider format support. File data is decoded or sent as base64; the app does not execute uploaded files or write them to a local filesystem. Concurrent multipart/base64 processing can still consume Worker memory; deployer load testing and suitable limits remain necessary.

URLs are restricted to HTTP(S), limited to 2048 characters, and checked against literal local/private hostname patterns. URL retrieval is delegated to Firecrawl. The local denylist is not a complete DNS/redirect SSRF boundary for the provider's own network; verify the provider's destination restrictions.

## Browser protections

Production SvelteKit form-origin checks remain enabled with no trusted cross-origin form origins. They do not authenticate non-browser API clients or constrain provider usage by themselves.

Dynamic responses, including hook rejections, receive frame protection, no-sniff, referrer/permissions policies, and CSP. The CSP permits inline scripts/styles and is not a replacement for escaped rendering. Static assets receive appropriate headers from the root `_headers` configuration.

## Deployment and reporting

Use HTTPS on the public Worker domain. Cloudflare Always Use HTTPS redirects HTTP traffic to HTTPS. Verify the active Cloudflare zone, Worker route and proxied DNS association, certificates and secret names. Health status means the app responds, not that keys or quotas work. Keep SDK/framework dependencies reviewed and updated.

Report suspected vulnerabilities privately to the maintainer. Do not publish secrets or exploit details in public issues.
