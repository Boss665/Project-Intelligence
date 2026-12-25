import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_URL, MAIN_DOMAIN } from "@/lib/config";
import { loginPath } from "@/lib/return-to";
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

/** Hosts that show Worldbuilder (src/app/world-app), worldbuilder.localhost included. */
const WORLD_HOSTS = hostList(process.env.WORLD_HOSTS ?? `worldbuilder.${MAIN_DOMAIN},worldbuilder.localhost`);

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

/** The address of Worldbuilder, where the other hosts send its folder. */
const WORLD_ORIGIN = (process.env.WORLD_ORIGIN ?? `https://worldbuilder.${MAIN_DOMAIN}`).replace(/\/+$/, "");

/** Pages anyone can open without signing in. */
const OPEN_PATHS = ["/login", "/login/recovery", "/signup", "/forgot", "/reset", "/site"];

/** The Terms and the Refund policy: served on every host, signed in or not. */
const LEGAL_PATHS = ["/terms", "/refunds"];

/** Where the Chat site's and Worldbuilder's pages live in src/app. */
const CHAT_DIR = "/chat-app";
const WORLD_DIR = "/world-app";

/** The sites with their own folder of pages: `moved` sends a path to another path on the same site. */
const OWN_SITES: Array<{ hosts: string[]; dir: string; moved: Record<string, string> }> = [
  // Old links to the Chat page land on the chat.
  { hosts: CHAT_HOSTS, dir: CHAT_DIR, moved: { "/chat": "/" } },
  // Worldbuilder is in private testing: no sign-ups or plans of its own yet.
  { hosts: WORLD_HOSTS, dir: WORLD_DIR, moved: { "/signup": "/login", "/plans": "/" } },
];

/** Study pages: on the Chat site and Worldbuilder they go to the same page on Study. */
const STUDY_ONLY = ["/family", "/study", "/worksheets", "/tutoring", "/syllabus"];

const under = (path: string, prefixes: string[]) => prefixes.some((p) => path === p || path.startsWith(`${p}/`));

/**
 * Four jobs, once admin pages are hidden from addresses outside ADMIN_ALLOWED_IPS:
 * 1. On the main domain, show the product website (src/app/site) at "/" and
 *    send any other path to the same path on the app's subdomain.
 * 2. On the Chat site's and Worldbuilder's hosts, show the pages in their
 *    folder (src/app/chat-app, src/app/world-app) at the same paths ("/" is
 *    the chat, or the list of worlds), and send Study's own pages (and the
 *    admin panel) to Study.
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
  if (under(path, ADMIN_ONLY) && !adminIpAllowed(clientIp(request))) {
    return NextResponse.rewrite(new URL("/not-found-admin", request.url), { status: 404 });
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

  const own = OWN_SITES.find((site) => site.hosts.includes(hostname));
  if (own) {
    if (under(path, STUDY_ONLY) || path === "/site") return NextResponse.redirect(`${APP_ORIGIN}${path}${search}`);
    if (Object.hasOwn(own.moved, path)) return NextResponse.redirect(`${scheme}://${host}${own.moved[path]}`);
    // The folder itself isn't an address.
    if (under(path, [own.dir])) return NextResponse.redirect(`${scheme}://${host}/`);
    if (!OPEN_PATHS.includes(path) && !request.cookies.has("sid")) return NextResponse.redirect(`${scheme}://${host}${loginPath(path + search)}`);
    return NextResponse.rewrite(new URL(`${own.dir}${path === "/" ? "" : path}${search}`, request.url));
  }

  // Study: Chat moved to its own site. The folders that hold the other sites' pages aren't served here.
  if (path === "/chat") return NextResponse.redirect(`${CHAT_ORIGIN}/`);
  if (under(path, [CHAT_DIR])) return NextResponse.redirect(`${CHAT_ORIGIN}${path.slice(CHAT_DIR.length) || "/"}${search}`);
  if (under(path, [WORLD_DIR])) return NextResponse.redirect(`${WORLD_ORIGIN}${path.slice(WORLD_DIR.length) || "/"}${search}`);

  if (OPEN_PATHS.includes(path) || request.cookies.has("sid")) return NextResponse.next();
  return NextResponse.redirect(`${scheme}://${host}/login`);
}

export const config = {
  // Icons stay outside the proxy so every host serves them (search engines read them from the main domain).
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|icon.png|apple-icon.png).*)"],
};
