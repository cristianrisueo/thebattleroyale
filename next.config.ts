import type { NextConfig } from "next";

// Next.js on Vercel with server routes. Pages are still prerendered as static
// HTML; the only server code is the archive API under src/app/api. The browser
// still talks to the model providers directly with the player's own keys: no
// provider key ever reaches the server.
const nextConfig: NextConfig = {
  images: { unoptimized: true },
  // Keeps screenshots (QA loop, OG card) free of the dev-mode badge.
  devIndicators: false,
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
