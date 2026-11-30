import type { RateLimit } from '@cloudflare/workers-types';

declare global {
  namespace App {
    interface Platform {
      env: {
        API_RATE_LIMITER: RateLimit;
        GENERAL_RATE_LIMITER: RateLimit;
        PROVIDER_RATE_LIMITER: RateLimit;
        FIRECRAWL_API_KEY?: string;
        GROQ_API_KEY?: string;
        OPENAI_API_KEY?: string;
      };
    }
  }
}

export {};
