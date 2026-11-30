import adapter from "@sveltejs/adapter-cloudflare";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),

  kit: {
    adapter: adapter(),

    // CSRF protection
    csrf: {
      trustedOrigins: [],
    },

    // Security settings for embedded apps
    embedded: false,

    // Strict aliasing
    alias: {},

    // Environment variable prefix (only PUBLIC_ vars exposed to client)
    env: {
      publicPrefix: "PUBLIC_",
      privatePrefix: "",
    },
  },
};

export default config;
