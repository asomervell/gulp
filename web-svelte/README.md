# Gulp web application

This directory contains the active Gulp RSVP speed reader built with SvelteKit and deployed to Cloudflare Workers.

See the [repository README](../README.md) for setup, controls, private service keys, deployment, limits, and tests.

```sh
cp .dev.vars.example .dev.vars
bun install --frozen-lockfile
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Pasted plain text works without service keys. For the built Worker:

```sh
npm run check
npm run build
npm test
npm run preview -- --ip 127.0.0.1 --port 8787
```

Tests run the packaged Worker in Miniflare with dummy credentials and intercepted provider requests. They do not load local secrets or make paid service calls.
