// The site's public address, for absolute links in share previews, the sitemap and canonical URLs.
// NEXT_PUBLIC_SITE_URL, else Vercel's production domain, else local development.
const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? (vercel ? `https://${vercel}` : "http://localhost:3000");
