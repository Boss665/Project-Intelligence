import { BookOpen, FileText, GraduationCap, MessagesSquare } from "lucide-react";
import { AuthShell } from "@/components/auth/shell";
import { Brand } from "@/components/brand";

const FEATURES = [
  { icon: MessagesSquare, text: "Chat with an AI that follows the Singapore syllabus, Primary 1 to JC 2" },
  { icon: BookOpen, text: "Turn your notes into flashcards and quizzes" },
  { icon: FileText, text: "Make practice worksheets to print, with an answer key" },
  { icon: GraduationCap, text: "Work through hard questions one step at a time" },
];

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <AuthShell brand={<Brand />} headline={["Your", "study", "desk,", "after", "dark."]} features={FEATURES}>
      {children}
    </AuthShell>
  );
}
