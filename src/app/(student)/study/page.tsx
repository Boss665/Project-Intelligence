import type { Metadata } from "next";
import { StudyScreen } from "@/components/student/study";

export const metadata: Metadata = { title: "Study" };

export default function Page() {
  return <StudyScreen />;
}
