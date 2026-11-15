import type { Metadata } from "next";
import { PromptsScreen } from "@/components/admin/prompts";

export const metadata: Metadata = { title: "System prompts" };

export default function Page() {
  return <PromptsScreen />;
}
