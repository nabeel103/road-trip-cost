// Next runs this in the browser before the page becomes interactive, so early crashes are caught too.
// Crashes while drawing the page don't get here: React hands those to app/[lang]/error.tsx.
import { CRASH_REPORTS, reportCrash } from "@/components/crash.ts";

if (CRASH_REPORTS) {
  // No error object: another site's script, or a harmless browser notice (ResizeObserver). Nothing to act on.
  window.addEventListener("error", (e) => { if (e.error) reportCrash(e.error); });
  window.addEventListener("unhandledrejection", (e) => { if (e.reason) reportCrash(e.reason); });
}
