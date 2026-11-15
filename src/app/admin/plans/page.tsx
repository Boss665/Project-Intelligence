import type { Metadata } from "next";
import { AdminPlansScreen } from "@/components/admin/plans";

export const metadata: Metadata = { title: "Plans & limits" };

export default function Page() {
  return <AdminPlansScreen />;
}
