import type { NextConfig } from "next";

// Ads come in frames from Google addresses that change, and Google publishes no list of them: with ads on, any https frame.
const frames = process.env.NEXT_PUBLIC_ADSENSE_CLIENT ? "https:" : "https://www.google.com";

// Basic hardening. The CSP leaves scripts and styles alone (Next's inline bootstrap would need nonces, which would
// make every page dynamic); it locks down framing, plugins, form targets and which sites may be embedded.
// ponytail: no script-src; add a nonce-based one if the site ever takes user content or third-party scripts grow.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=()" },
  { key: "Content-Security-Policy", value: `frame-ancestors 'none'; frame-src ${frames}; object-src 'none'; base-uri 'self'; form-action 'self'` },
];

// Who gets the title, description and canonical link inside <head>. The home page's wait for the share link's query, so
// Next sends them later, in <body>, where crawlers that run no JavaScript may miss them. This replaces Next's own list
// (next/dist/shared/lib/router/utils/html-bots.js): "bot" covers most of it and the AI crawlers, the rest is named.
const htmlLimitedBots = /bot|crawler|spider|-Google|Google-|googleweblight|Chrome-Lighthouse|Slurp|yandex|sogou|tumblr|vkShare|quora link preview|ia_archiver|BingPreview|facebookexternalhit|facebookcatalog|meta-external|meta-webindexer|WhatsApp|SkypeUriPreview|Yeti|ChatGPT-User|Claude-User|Perplexity-User/i;

const nextConfig: NextConfig = {
  htmlLimitedBots,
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
