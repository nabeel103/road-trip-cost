// Sends "/" to the visitor's language ("/en" or "/ur"), keeping the query so old share links still open.
import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_LOCALE, isLocale } from "@/i18n/locales.ts";

// Browsers list languages in order of preference; the first one we support wins.
const preferred = (header: string | null) =>
  (header ?? "").split(",").map((p) => p.split(";")[0].trim().slice(0, 2).toLowerCase()).find(isLocale) ?? DEFAULT_LOCALE;

export function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();
  url.pathname = `/${preferred(request.headers.get("accept-language"))}`;
  return NextResponse.redirect(url);
}

export const config = { matcher: "/" };
