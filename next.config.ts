import type { NextConfig } from "next";

// Fully static site: the browser talks to Anthropic directly, so there are no
// API routes. Cache Components / Partial Prefetching are unsupported with
// static export, so they stay off.
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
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
