/**
 * Who a request comes from, and whether that address may reach the admin
 * panel. No database here, so src/proxy.ts can use it too.
 */
import { BlockList, isIP } from "node:net";

/**
 * The visitor's address for rate limits. CLIENT_IP_HEADER must be a header
 * overwritten by the private reverse proxy (see DEPLOY.md). For Caddy
 * without Cloudflare, use the last address Caddy adds to X-Forwarded-For.
 */
export function clientIp(request: { headers: Headers }) {
  const header = process.env.CLIENT_IP_HEADER?.trim().toLowerCase();
  const address = (header ? request.headers.get(header) : request.headers.get("x-forwarded-for")?.split(",").at(-1))?.trim();
  if (!address || address.includes("%")) return "local";
  if (isIP(address) === 4) return address;
  if (isIP(address) !== 6) return "local";
  // Use one representation even if the proxy changes how it formats IPv6.
  return new URL(`http://[${address}]`).hostname.slice(1, -1);
}

let cached: { raw: string; list: BlockList | null; local: boolean } | null = null;

/**
 * ADMIN_ALLOWED_IPS: addresses or ranges (203.0.113.7, 203.0.113.0/24,
 * 2001:db8::/48), comma-separated, that may reach the admin panel; "local"
 * allows requests with no forwarded address (your own computer). Empty or
 * unset: any address (the Oracle security list does the job instead).
 */
function allowList() {
  const raw = (process.env.ADMIN_ALLOWED_IPS ?? "").trim();
  if (cached?.raw === raw) return cached;
  let list: BlockList | null = null;
  let local = false;
  for (const entry of raw.split(",").map((e) => e.trim()).filter(Boolean)) {
    if (entry === "local") {
      local = true;
      list ??= new BlockList();
      continue;
    }
    const [address, bits] = entry.split("/");
    const family = isIP(address);
    if (!family) {
      console.error(`[admin] ADMIN_ALLOWED_IPS has "${entry}", which isn't an address or range. It's ignored.`);
      continue;
    }
    const type = family === 4 ? "ipv4" : "ipv6";
    list ??= new BlockList();
    if (bits === undefined) list.addAddress(address, type);
    else {
      const prefix = Number(bits);
      if (!Number.isInteger(prefix) || prefix < 0 || prefix > (family === 4 ? 32 : 128)) {
        console.error(`[admin] ADMIN_ALLOWED_IPS has "${entry}", whose range size isn't right. It's ignored.`);
        continue;
      }
      list.addSubnet(address, prefix, type);
    }
  }
  // Every entry was bad: let nobody in rather than everybody.
  if (raw && !list) list = new BlockList();
  if (raw && !process.env.CLIENT_IP_HEADER?.trim()) {
    console.error(
      "[admin] ADMIN_ALLOWED_IPS is set but CLIENT_IP_HEADER isn't. Behind Cloudflare every visitor then looks like a Cloudflare address, " +
        "so the admin panel answers 404 to everyone. Set CLIENT_IP_HEADER as in DEPLOY.md step 10 first."
    );
  }
  cached = { raw, list, local };
  return cached;
}

/** Whether this address may reach the admin panel (always, when ADMIN_ALLOWED_IPS is empty). */
export function adminIpAllowed(ip: string) {
  const { list, local } = allowList();
  if (!list) return true;
  if (ip === "local") return local;
  return list.check(ip, isIP(ip) === 4 ? "ipv4" : "ipv6");
}
