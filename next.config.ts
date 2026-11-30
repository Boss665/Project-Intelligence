import type { NextConfig } from "next";

const turnstile = "https://challenges.cloudflare.com";
const contentSecurityPolicy = [
  "default-src 'self'",
  // The prerendered Next.js pages include inline bootstrap scripts.
  `script-src 'self' 'unsafe-inline' ${turnstile}`,
  "script-src-attr 'none'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:", // QR codes and HTTPS images in Markdown replies.
  `frame-src ${turnstile}`,
  `connect-src 'self' ${turnstile}`,
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // Builds a self-contained server in .next/standalone, used by the Dockerfile.
  output: "standalone",
  // pdfkit reads its own font data files at run time, and @napi-rs/canvas
  // (drawing scanned PDF pages as images) is native code, so neither is bundled.
  serverExternalPackages: ["pdfkit", "@napi-rs/canvas"],
  // The worksheet PDF export reads these fonts from node_modules; copy them into the standalone build.
  outputFileTracingIncludes: {
    "/api/**": ["./node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf", "./node_modules/dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf"],
  },
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
        // The development runtime uses eval and a hot-reload connection.
        ...(process.env.NODE_ENV === "production" ? [{ key: "Content-Security-Policy", value: contentSecurityPolicy }] : []),
      ],
    }];
  },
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
