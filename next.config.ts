import type { NextConfig } from "next";

// Basic hardening. The CSP leaves scripts and styles alone (Next's inline bootstrap would need nonces, which would
// make every page dynamic); it locks down framing, plugins, form targets and which sites may be embedded.
// ponytail: no script-src; add a nonce-based one if the site ever takes user content or third-party scripts grow.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; frame-src https://www.google.com; object-src 'none'; base-uri 'self'; form-action 'self'" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  headers: async () => [{ source: "/:path*", headers: securityHeaders }],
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
