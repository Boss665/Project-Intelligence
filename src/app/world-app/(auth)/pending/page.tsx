import type { Metadata } from "next";
import { PendingNotice } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Waiting for approval" };

export default function Page() {
  return <PendingNotice site="world" />;
}
