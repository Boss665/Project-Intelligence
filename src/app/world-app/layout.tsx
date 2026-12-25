import type { Metadata } from "next";
import "@fontsource-variable/literata";
import "@fontsource-variable/literata/wght-italic.css";
import { ChartSky } from "@/components/world/chart-sky";
import { WORLD_NAME } from "@/lib/config";

/**
 * Worldbuilder (worldbuilder. subdomain). src/proxy.ts shows these pages at
 * the site's own paths: "/" is the list of worlds, "/world?id=…" one world.
 */
export const metadata: Metadata = {
  title: { default: WORLD_NAME, template: `%s · ${WORLD_NAME}` },
  description: "Build settings for stories and games: a wiki, a map, a timeline, and an AI that keeps track of it all.",
  // In private testing, so it stays out of search results.
  robots: { index: false },
};

export default function WorldSiteLayout({ children }: LayoutProps<"/world-app">) {
  return (
    <>
      <ChartSky />
      {children}
    </>
  );
}
