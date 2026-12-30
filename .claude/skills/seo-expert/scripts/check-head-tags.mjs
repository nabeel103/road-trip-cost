#!/usr/bin/env node
// Do crawlers get the title, description and canonical inside <head>? Next.js can stream them into <body>.
// Usage: node check-head-tags.mjs <url> [url...]   Exits 1 if any tag is missing or outside <head>.
// Sends bot names from your own address: a firewall may treat the real bots differently.
const BOTS = {
  browser: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  Googlebot: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  Bingbot: "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
  "OAI-SearchBot": "OAI-SearchBot/1.0",
  PerplexityBot: "PerplexityBot/1.0",
  "Claude-SearchBot": "Claude-SearchBot/1.0",
  WhatsApp: "WhatsApp/2.23",
  Twitterbot: "Twitterbot/1.0",
};
const TAGS = { title: /<title[\s>]/i, description: /<meta[^>]+name="description"/i, canonical: /<link[^>]+rel="canonical"/i };

const urls = process.argv.slice(2);
if (!urls.length) { console.error("Usage: node check-head-tags.mjs <url> [url...]"); process.exit(2); }

let bad = 0;
for (const url of urls) {
  console.log(url);
  for (const [bot, ua] of Object.entries(BOTS)) {
    try {
      const res = await fetch(url, { headers: { "user-agent": ua }, signal: AbortSignal.timeout(15000) });
      const html = await res.text(), end = html.search(/<\/head>/i);
      const where = Object.entries(TAGS).map(([tag, re]) => {
        const at = html.search(re);
        return `${tag}=${at < 0 ? "MISSING" : at < end ? "head" : "BODY"}`;
      });
      const ok = res.ok && where.every((w) => w.endsWith("=head"));
      if (!ok) bad++;
      console.log(`  ${ok ? "ok  " : "FAIL"} ${bot.padEnd(17)} ${res.status} ${where.join(" ")}`);
    } catch (e) {
      bad++;
      console.log(`  FAIL ${bot.padEnd(17)} ${e.message}`);
    }
  }
}
process.exitCode = bad ? 1 : 0;
