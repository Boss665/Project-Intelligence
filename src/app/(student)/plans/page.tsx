import type { Metadata } from "next";
import { PlansScreen } from "@/components/student/plans";

export const metadata: Metadata = { title: "Plans" };

export default function Page() {
  return <PlansScreen />;
}
