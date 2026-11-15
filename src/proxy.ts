import { NextResponse, type NextRequest } from "next/server";

/**
 * Sends visitors without a sign-in cookie to the sign-in page. This only
 * saves them a blank screen: the real checks happen in src/server, on every
 * request for data.
 */
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const open = path === "/login" || path === "/signup";
  if (open || request.cookies.has("sid")) return NextResponse.next();

  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host;
  const scheme = request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(":", "");
  return NextResponse.redirect(`${scheme}://${host}/login`);
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
