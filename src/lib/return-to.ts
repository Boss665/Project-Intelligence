/** Coming back to the page someone was sent away from, once they've signed in: /login?next=/world?id=… */

export const loginPath = (from: string) => (from === "/" ? "/login" : `/login?next=${encodeURIComponent(from)}`);

/** The page named by `next` in an address's search, or "/". Only ever a path on the same site: anyone can write a link. */
export function returnPath(search: string) {
  const next = new URLSearchParams(search).get("next") ?? "";
  if (!next.startsWith("/") || !URL.canParse(next, "http://here")) return "/";
  const url = new URL(next, "http://here");
  const path = url.pathname + url.search;
  // Checked again once it's tidied up: "/.//evil.com" becomes "//evil.com", which is another site.
  return url.origin === "http://here" && !path.startsWith("//") ? path : "/";
}
