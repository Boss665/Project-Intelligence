import type { Metadata } from "next";
import { SyllabusScreen } from "@/components/student/syllabus";

export const metadata: Metadata = { title: "Syllabus" };

export default function Page() {
  return <SyllabusScreen />;
}
