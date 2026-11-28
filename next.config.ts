import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // cacheComponents/partialPrefetching off: every page is per-user live data.
  // airport search reads this file at runtime
  outputFileTracingIncludes: { "/api/airports": ["./data/airports.json"], "/trips/[id]/edit": ["./data/airports.json"] },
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
