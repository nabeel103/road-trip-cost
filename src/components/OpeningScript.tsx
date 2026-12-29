"use client";
// Runs before the first paint: a link with a trip hides the first screen until its own is ready (globals.css, TripApp).
// Only the server's copy is a script; React warns about one it would draw itself (a change of language).
const CODE = 'if(/[?&]from=/.test(location.search))document.documentElement.dataset.opening=""';
export const OpeningScript = () => (
  <script type={typeof window === "undefined" ? "text/javascript" : "text/plain"} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: CODE }} />
);
