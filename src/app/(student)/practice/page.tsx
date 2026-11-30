import type { Metadata } from "next";
import { PracticeScreen } from "@/components/student/practice";

export const metadata: Metadata = { title: "Practice" };

export default function Page() {
  return <PracticeScreen />;
}
