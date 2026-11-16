import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
