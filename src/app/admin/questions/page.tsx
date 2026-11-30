import type { Metadata } from "next";
import { QuestionBankScreen } from "@/components/admin/question-bank";

export const metadata: Metadata = { title: "Question bank" };

export default function Page() {
  return <QuestionBankScreen />;
}
