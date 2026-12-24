import { SWRConfig } from "swr";

/**
 * Screens here load the whole world once and share it, so clicking through
 * the wiki reuses what was just loaded instead of asking again on every page
 * (an account may make 60 requests a minute). Saving something still refreshes it.
 */
const REUSE = { dedupingInterval: 20_000 };

export default function WorldAppLayout({ children }: LayoutProps<"/world-app">) {
  return <SWRConfig value={REUSE}>{children}</SWRConfig>;
}
