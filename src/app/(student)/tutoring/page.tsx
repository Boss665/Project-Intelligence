import type { Metadata } from "next";
import { TutoringScreen } from "@/components/student/tutoring";

export const metadata: Metadata = { title: "Tutoring" };

export default function Page() {
  return <TutoringScreen />;
}
