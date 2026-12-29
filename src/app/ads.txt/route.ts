// Says who may sell this site's ads. f08c47fec0942fa0 is Google's own id, the same for every publisher.
import { ADSENSE_CLIENT } from "@/lib/ads.ts";

export const GET = () => ADSENSE_CLIENT
  ? new Response(`google.com, ${ADSENSE_CLIENT.replace(/^ca-/, "")}, DIRECT, f08c47fec0942fa0\n`, { headers: { "Content-Type": "text/plain" } })
  : new Response(null, { status: 404 });
