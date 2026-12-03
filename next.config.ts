import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // a signed-out visitor at "/" gets the public front page, not a sign-in wall
  async rewrites() {
    return { beforeFiles: [{ source: "/", missing: [{ type: "cookie" as const, key: "meno_session" }], destination: "/about" }], afterFiles: [], fallback: [] };
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" }, // the Approve page can't be hidden inside another site
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      // signed links live in this address: never pass it on
      { source: "/decide", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
    ];
  },
  // cacheComponents/partialPrefetching off: every page is per-user live data.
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
