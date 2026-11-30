import type { Handle } from "@sveltejs/kit";

/**
 * Security headers for all responses
 */
function addSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);

  // Prevent clickjacking
  headers.set("X-Frame-Options", "DENY");

  // Prevent MIME type sniffing
  headers.set("X-Content-Type-Options", "nosniff");

  // XSS protection (legacy browsers)
  headers.set("X-XSS-Protection", "1; mode=block");

  // Referrer policy
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");

  // Permissions policy - restrict sensitive APIs
  headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  );

  // Content Security Policy
  headers.set(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'", // SvelteKit needs inline scripts
      "style-src 'self' 'unsafe-inline'", // Tailwind needs inline styles
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  );

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

// Cloudflare owns the counters and supplies the client address through the adapter.
// Never use caller-controlled X-Forwarded-For or X-Real-IP as an identity.
export const handle: Handle = async ({ event, resolve }) => {
  const { request, url, platform } = event;
  const respond = (status: number, message: string, headers?: HeadersInit) =>
    addSecurityHeaders(new Response(JSON.stringify({ message }), {
      status, headers: { "Content-Type": "application/json", ...headers },
    }));
  const suspiciousPaths = ["/.env", "/.dev.vars", "/.git", "/wp-admin", "/wp-login",
    "/phpmyadmin", "/admin", "/.htaccess", "/config", "/backup"];
  if (suspiciousPaths.some((path) => url.pathname.toLowerCase().startsWith(path))) {
    return respond(404, "Not Found");
  }

  // SvelteKit resolves/decodes route IDs before invoking this hook. Classifying
  // raw URL paths would let encoded aliases skip the API/provider guards.
  const routeId = event.route.id ?? url.pathname;
  // Health checks must not consume the visitor or paid-service budgets.
  if (routeId !== "/api/health") {
    const isApiRequest = routeId.startsWith("/api/");
    const limiter = isApiRequest
      ? platform?.env?.API_RATE_LIMITER
      : platform?.env?.GENERAL_RATE_LIMITER;
    const providerRequest = request.method === "POST" &&
      ["/api/extract", "/api/summarize"].includes(routeId);
    if (!limiter || (providerRequest && !platform?.env?.PROVIDER_RATE_LIMITER)) {
      return respond(503, "Request protection is unavailable. Please try again later.");
    }

    try {
      const address = event.getClientAddress();
      if (!address) return respond(503, "Client address is unavailable.");
      const { success } = await limiter.limit({ key: address });
      if (!success) {
        return respond(429, "Please slow down and try again later.", { "Retry-After": "60" });
      }
      if (providerRequest) {
        const budget = await platform!.env.PROVIDER_RATE_LIMITER.limit({ key: "gulp-provider-requests" });
        if (!budget.success) {
          return respond(429, "The service is busy. Please try again later.", { "Retry-After": "60" });
        }
      }
    } catch {
      // Binding or address failures must never bypass protection for paid APIs.
      return respond(503, "Request protection is unavailable. Please try again later.");
    }
  }

  return addSecurityHeaders(await resolve(event));
};
