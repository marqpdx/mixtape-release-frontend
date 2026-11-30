// apps/crossroads/next.config.ts

import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    // Genuinely public content only (group banners, profile avatars) --
    // these resolve to stable, unsigned URLs via PublicMediaStorage /
    // public_key_to_url() (mixtape-release-core), so next/image can fully
    // optimize them. Do not point next/image at a presigned Stash URL --
    // expiring signature query params defeat next/image's URL-keyed
    // optimizer cache. See
    // puddlejump/reference/patterns/image-handling-cheatsheet.md.
    remotePatterns: [
      {
        protocol: "https",
        hostname: "assets.crossroads.place",
      },
      // Local SeaweedFS S3-compatible gateway for development (not MinIO, despite the look-alike host/port)
      ...(!isProd
        ? [
            { protocol: "http" as const, hostname: "127.0.0.1", port: "9000" },
            { protocol: "http" as const, hostname: "localhost", port: "9000" },
          ]
        : []),
    ],
  },
  transpilePackages: [
    "@mixtape/core",
    "@mixtape/api",
    "@mixtape/content",
    "leaflet",
    "react-leaflet",
    "framer-motion",
    "motion-dom",
  ],
  allowedDevOrigins: [
    "http://127.0.0.1:3010",
    "http://localhost:3010",
    // Tenant subdomains used in local dev testing (e.g. mindful-brilliance-test.localhost:3010)
    "http://mindful-brilliance.localhost:3010",
    "http://mindful-brilliance-test.localhost:3010",
  ],

  async headers() {
    return [
      {
        // Baseline browser protections for all routes.
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
        ],
      },
      {
        // CSP for the Crossroads Page public group route only.
        // Primary control: sanitized template slots (typed values via React JSX).
        // This header is the defense-in-depth backstop (DB-0002 Decision 2).
        // Negative lookahead excludes known non-group top-level routes so that
        // Next.js hydration scripts aren't blocked on those pages.
        // catalyst excluded: it is an authenticated app route, not a public group page.
        // working-papers, code-summary excluded: static pages, not group pages.
        source: "/:slug((?!get-started$|about$|pricing$|contact$|catalyst$|working-papers$|code-summary$)[a-z][a-z0-9-]*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' https://analytics.crossroads.place",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: https:",
              "font-src 'self'",
              "connect-src 'self' https://analytics.crossroads.place",
              "frame-ancestors 'none'",
              "object-src 'none'",
              "base-uri 'self'",
            ].join("; "),
          },
        ],
      },
    ];
  },

  async rewrites() {
    const appBase =
      process.env.NODE_ENV === "development"
        ? "http://localhost:3011"
        : "https://app.crossroads.place";
    return [
      // Route /app and anything under it to the Mixtape app zone.
      // IMPORTANT: keep `/app` in the destination path.
      // The Mixtape app is built with `basePath: "/app"` and emits internal
      // RSC/navigation requests like `/app?_rsc=...`. Removing `/app` here
      // breaks those requests and causes `_not-found` responses.
      {
        source: "/app",
        destination: `${appBase}/app`,
      },
      {
        source: "/app/:path*",
        destination: `${appBase}/app/:path*`,
      },
    ];
  },
};

export default nextConfig;
