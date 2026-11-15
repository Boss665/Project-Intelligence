import type { Metadata } from "next";
import { ProvidersScreen } from "@/components/admin/providers";

export const metadata: Metadata = { title: "Providers & API keys" };

export default function Page() {
  return <ProvidersScreen />;
}
