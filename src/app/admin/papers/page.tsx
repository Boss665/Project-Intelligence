import type { Metadata } from "next";
import { PapersScreen } from "@/components/admin/papers";

export const metadata: Metadata = { title: "Test papers" };

export default function Page() {
  return <PapersScreen />;
}
