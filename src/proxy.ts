import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_URL, MAIN_DOMAIN } from "@/lib/config";
import { adminIpAllowed, clientIp } from "@/server/client-ip";

const hostList = (value: string) =>
  value
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);

/**
 * Hosts that show the main website instead of the app. Set SITE_HOSTS
 * (comma-separated) to override, e.g. for a staging domain.
 */
const SITE_HOSTS = hostList(process.env.SITE_HOSTS ?? `${MAIN_DOMAIN},www.${MAIN_DOMAIN}`);

/**
 * Hosts that show the Chat site (src/app/chat-app). chat.localhost works on
 * your own computer: browsers send *.localhost to this machine.
 */
const CHAT_HOSTS = hostList(process.env.CHAT_HOSTS ?? `chat.${MAIN_DOMAIN},chat.localhost`);

/**
 * Hosts that show the admin panel (src/app/admin), for Study and the Chat
 * site alike. On the product subdomains /admin is sent here. Set
 * ADMIN_HOSTS to empty to serve the admin panel on every host again.
 */
const ADMIN_HOSTS = hostList(process.env.ADMIN_HOSTS ?? `home.${MAIN_DOMAIN},home.localhost`);
const ADMIN_ORIGIN = (process.env.ADMIN_ORIGIN ?? ADMIN_URL).replace(/\/+$/, "");
/** Admin-only pages: the panel and the admin's recovery sign-in. */
const ADMIN_ONLY = ["/admin", "/login/recovery"];
/** What the admin host serves besides the panel: signing in and out. */
const ADMIN_HOST_PATHS = ["/login", "/forgot", "/reset", "/pending"];

/** The address of the Study app, where the main website and the Chat site send Study paths. */
const APP_ORIGIN = (process.env.APP_ORIGIN ?? `https://app.${MAIN_DOMAIN}`).replace(/\/+$/, "");
/** The address of the Chat site, where Study sends its old Chat page. */
const CHAT_ORIGIN = (process.env.CHAT_ORIGIN ?? `https://chat.${MAIN_DOMAIN}`).replace(/\/+$/, "");

/** Pages anyone can open without signing in. */
const OPEN_PATHS = ["/login", "/login/recovery", "/signup", "/forgot", "/reset", "/site"];

/** The Terms and the Refund policy: served on every host, signed in or not. */
const LEGAL_PATHS = ["/terms", "/refunds"];

/** Where the Chat site's pages live in src/app. */
const CHAT_DIR = "/chat-app";

/** Study pages: on the Chat site they go to the same page on Study. */
const STUDY_ONLY = ["/family", "/study", "/worksheets", "/tutoring", "/syllabus"];

const under = (path: string, prefixes: string[]) => prefixes.some((p) => path === p || path.startsWith(`${p}/`));

/**
 * Four jobs, once admin pages are hidden from addresses outside ADMIN_ALLOWED_IPS:
 * 1. On the main domain, show the product website (src/app/site) at "/" and
 *    send any other path to the same path on the app's subdomain.
 * 2. On the Chat site's host, show the pages in src/app/chat-app at the same
 *    paths ("/" is the chat, "/plans" its plans), and send Study's own pages
 *    (and the admin panel) to Study.
 * 3. On the admin host (home.), show the admin panel; everything else goes
 *    to Study. On the product subdomains, /admin goes to the admin host.
 * 4. Send visitors without a sign-in cookie to the sign-in page. This only
 *    saves them a blank screen: the real checks happen in src/server, on
 *    every request for data.
 */
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const search = request.nextUrl.search;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host;
  const hostname = host.split(":")[0].toLowerCase();
  const scheme = request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(":", "");

  if (LEGAL_PATHS.includes(path)) return NextResponse.next();

  // Outside ADMIN_ALLOWED_IPS the admin pages are an ordinary "not found", so they don't confirm a panel is there.
  // (The API refuses the same addresses on its own; this only keeps the screens quiet.)
  // A plain 404 straight from here: a rewrite would run these rules again on the admin host and turn into a redirect.
  if (under(path, ADMIN_ONLY) && !adminIpAllowed(clientIp(request))) {
    return new NextResponse("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }

  if (SITE_HOSTS.includes(hostname)) {
    if (path === "/") return NextResponse.rewrite(new URL("/site", request.url));
    if (path === "/site") return NextResponse.redirect(new URL("/", request.url));
    return NextResponse.redirect(`${APP_ORIGIN}${path}${search}`);
  }

  if (ADMIN_HOSTS.includes(hostname)) {
    if (path === "/") return NextResponse.redirect(`${scheme}://${host}/admin`);
    if (!under(path, ADMIN_ONLY) && !ADMIN_HOST_PATHS.includes(path)) return NextResponse.redirect(`${APP_ORIGIN}${path}${search}`);
    if (OPEN_PATHS.includes(path) || request.cookies.has("sid")) return NextResponse.next();
    return NextResponse.redirect(`${scheme}://${host}/login`);
  }

  // The admin panel lives on the admin host. Your own computer (localhost) serves it anywhere.
  if (ADMIN_HOSTS.length > 0 && under(path, ADMIN_ONLY) && hostname.endsWith(MAIN_DOMAIN)) {
    return NextResponse.redirect(`${ADMIN_ORIGIN}${path}${search}`);
  }

  if (CHAT_HOSTS.includes(hostname)) {
    if (under(path, STUDY_ONLY) || path === "/site") return NextResponse.redirect(`${APP_ORIGIN}${path}${search}`);
    // Old links to the Chat page and to the folder itself land on the chat.
    if (path === "/chat" || under(path, [CHAT_DIR])) return NextResponse.redirect(`${scheme}://${host}/`);
    if (!OPEN_PATHS.includes(path) && !request.cookies.has("sid")) return NextResponse.redirect(`${scheme}://${host}/login`);
    return NextResponse.rewrite(new URL(`${CHAT_DIR}${path === "/" ? "" : path}${search}`, request.url));
  }

  // Study: Chat moved to its own site. The folder that holds the Chat site's pages isn't served here.
  if (path === "/chat") return NextResponse.redirect(`${CHAT_ORIGIN}/`);
  if (under(path, [CHAT_DIR])) return NextResponse.redirect(`${CHAT_ORIGIN}${path.slice(CHAT_DIR.length) || "/"}${search}`);

  if (OPEN_PATHS.includes(path) || request.cookies.has("sid")) return NextResponse.next();
  return NextResponse.redirect(`${scheme}://${host}/login`);
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
