import type { Metadata } from "next";
import { ParentGate } from "@/components/parent/family";

export const metadata: Metadata = { title: "Family" };

export default function ParentLayout({ children }: LayoutProps<"/family">) {
  return <ParentGate>{children}</ParentGate>;
}
