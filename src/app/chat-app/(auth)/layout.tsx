import { Lightbulb, MessagesSquare, PenLine, ShieldCheck } from "lucide-react";
import { AuthShell } from "@/components/auth/shell";
import { Brand } from "@/components/brand";
import { CHAT_NAME } from "@/lib/config";

const FEATURES = [
  { icon: MessagesSquare, text: "Ask anything: questions, explanations, everyday advice" },
  { icon: PenLine, text: "Draft messages, emails and stories together" },
  { icon: Lightbulb, text: "Plan trips, meals and weekends, or just think out loud" },
  { icon: ShieldCheck, text: "One account for Nightfall Study and Chat" },
];

export default function ChatAuthLayout({ children }: LayoutProps<"/chat-app">) {
  return (
    <AuthShell
      brand={<Brand name={CHAT_NAME} accent="var(--color-chat)" />}
      headline={["Say", "it", "out", "loud,", "after", "dark."]}
      features={FEATURES}
    >
      {children}
    </AuthShell>
  );
}
