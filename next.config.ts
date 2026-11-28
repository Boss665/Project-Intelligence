import type { NextConfig } from "next";

/**
 * Security response headers, sent on every route.
 *
 * The Content-Security-Policy is a backstop against script injection; it also
 * stops the pages being framed (clickjacking). Turnstile's widget needs
 * challenges.cloudflare.com for its script, its frame and its calls. Inline
 * scripts/styles are allowed because the framework emits them without a nonce;
 * `object-src 'none'`, `base-uri 'self'` and `frame-ancestors 'none'` still
 * close the usual injection and framing holes. In development the dev server
 * and hot-reload need 'unsafe-eval' and a websocket, allowed only there.
 */
function securityHeaders() {
  const dev = process.env.NODE_ENV !== "production";
  const csp = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com${dev ? " 'unsafe-eval'" : ""}`,
    `connect-src 'self' https://challenges.cloudflare.com${dev ? " ws: wss:" : ""}`,
    "frame-src https://challenges.cloudflare.com",
    "worker-src 'self' blob:",
    "upgrade-insecure-requests",
  ].join("; ");
  return [
    { key: "Content-Security-Policy", value: csp },
    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "Cross-Origin-Resource-Policy", value: "same-site" },
  ];
}

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders() }];
  },
  // Builds a self-contained server in .next/standalone, used by the Dockerfile.
  output: "standalone",
  // pdfkit reads its own font data files at run time, so it isn't bundled.
  serverExternalPackages: ["pdfkit"],
  // The worksheet PDF export reads these fonts from node_modules; copy them into the standalone build.
  outputFileTracingIncludes: {
    "/api/**": ["./node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf", "./node_modules/dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf"],
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
