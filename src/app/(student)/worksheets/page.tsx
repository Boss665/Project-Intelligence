import type { Metadata } from "next";
import { WorksheetsScreen } from "@/components/student/worksheets";

export const metadata: Metadata = { title: "Worksheets" };

export default function Page() {
  return <WorksheetsScreen />;
}
