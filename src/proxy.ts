import { NextResponse, type NextRequest } from "next/server";
import { MAIN_DOMAIN } from "@/lib/config";

/**
 * Hosts that show the main website instead of the app. Set SITE_HOSTS
 * (comma-separated) to override, e.g. for a staging domain.
 */
const SITE_HOSTS = (process.env.SITE_HOSTS ?? `${MAIN_DOMAIN},www.${MAIN_DOMAIN}`)
  .split(",")
  .map((host) => host.trim().toLowerCase())
  .filter(Boolean);

/** The address of the Study app, where the main website sends app paths. */
const APP_ORIGIN = process.env.APP_ORIGIN ?? `https://app.${MAIN_DOMAIN}`;

/** Pages anyone can open without signing in. */
const OPEN_PATHS = ["/login", "/login/recovery", "/signup", "/forgot", "/reset", "/site"];

/**
 * Two jobs:
 * 1. On the main domain, show the product website (src/app/site) at "/" and
 *    send any other path to the same path on the app's subdomain.
 * 2. On the app, send visitors without a sign-in cookie to the sign-in page.
 *    This only saves them a blank screen: the real checks happen in
 *    src/server, on every request for data.
 */
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host;
  const hostname = host.split(":")[0].toLowerCase();

  if (SITE_HOSTS.includes(hostname)) {
    if (path === "/") return NextResponse.rewrite(new URL("/site", request.url));
    if (path === "/site") return NextResponse.redirect(new URL("/", request.url));
    return NextResponse.redirect(`${APP_ORIGIN}${path}${request.nextUrl.search}`);
  }

  if (OPEN_PATHS.includes(path) || request.cookies.has("sid")) return NextResponse.next();

  const scheme = request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(":", "");
  return NextResponse.redirect(`${scheme}://${host}/login`);
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
