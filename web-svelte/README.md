# Gulp web application

This directory contains the active Gulp RSVP speed reader built with SvelteKit.

See the [repository README](../README.md) for verified prerequisites, setup, reader controls, optional API services, production startup, testing, and troubleshooting.

From this directory:

```sh
cp .env.example .env
bun install --frozen-lockfile
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Pasted plain text requires no API keys.

To check and test:

```sh
npm run check
npm run build
npm test
```

`npm test` starts and stops the production build on a temporary local port. Build first. Live provider calls are excluded from the tests.
