import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const securityHeaders = [
  { key: "X-Frame-Options",           value: "DENY" },
  { key: "X-Content-Type-Options",    value: "nosniff" },
  { key: "X-DNS-Prefetch-Control",    value: "on" },
  { key: "Referrer-Policy",           value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy",        value: "camera=(self), microphone=(), geolocation=(self), payment=(self)" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: https://translate.google.com https://translate.googleapis.com https://translate-pa.googleapis.com https://www.gstatic.com https://maps.googleapis.com https://maps.gstatic.com https://sdk.cashfree.com https://challenges.cloudflare.com",
      "script-src-elem 'self' 'unsafe-inline' blob: https://translate.google.com https://translate.googleapis.com https://translate-pa.googleapis.com https://www.gstatic.com https://maps.googleapis.com https://maps.gstatic.com https://sdk.cashfree.com https://challenges.cloudflare.com",
      "worker-src 'self' blob:",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://translate.googleapis.com https://www.gstatic.com",
      "font-src 'self' https://fonts.gstatic.com https://translate.googleapis.com https://www.gstatic.com",
      "img-src 'self' data: blob: https://translate.googleapis.com https://www.gstatic.com https://maps.googleapis.com https://maps.gstatic.com *.googleapis.com https://res.cloudinary.com *.cloudinary.com",
      "connect-src 'self' https://translate.googleapis.com https://translate-pa.googleapis.com https://www.gstatic.com https://maps.googleapis.com https://maps.gstatic.com *.googleapis.com https://res.cloudinary.com *.cloudinary.com https://*.cashfree.com https://challenges.cloudflare.com",
      // Cashfree checkout SDK (admin billing) — was blocked by the policy before.
      "frame-src 'self' blob: data: https://translate.googleapis.com https://*.cashfree.com https://challenges.cloudflare.com",
      "object-src 'none'",
      "frame-ancestors 'none'",
      // No <base> tags are used; blocks base-tag injection redirecting relative script URLs.
      "base-uri 'self'",
      "form-action 'self' https://*.cashfree.com",
      "upgrade-insecure-requests",
      // M10: send violations to /api/csp-report (Reporting API + legacy fallback for
      // browsers without report-to support).
      "report-uri /api/csp-report",
      "report-to csp-endpoint",
    ].join("; "),
  },
  { key: "Reporting-Endpoints", value: 'csp-endpoint="/api/csp-report"' },
];

const nextConfig: NextConfig = {
  transpilePackages: ["lucide-react"],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
  },
  experimental: {
    webpackBuildWorker: false,
    serverActions: {
      // Largest legitimate server-action payloads: 10 MB documents sent as base64
      // (~13.4 MB) and client-built Excel sheets. Uploads go through API routes.
      bodySizeLimit: "25mb",
    },
  },
  async headers() {
    if (process.env.NODE_ENV !== "production") {
      return [];
    }
    return [
      {
        // Apply security headers only to pages and API routes, NOT to static assets
        source: "/((?!_next/static|_next/image|favicon.ico).*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default withNextIntl(nextConfig);


