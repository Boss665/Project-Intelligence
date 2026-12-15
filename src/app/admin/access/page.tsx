import type { Metadata } from "next";
import { AccessLogScreen } from "@/components/admin/access-log";

export const metadata: Metadata = { title: "Access log" };

export default function Page() {
  return <AccessLogScreen />;
}
