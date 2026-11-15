import type { Metadata } from "next";
import { TiersScreen } from "@/components/admin/tiers";

export const metadata: Metadata = { title: "AI tiers" };

export default function Page() {
  return <TiersScreen />;
}
