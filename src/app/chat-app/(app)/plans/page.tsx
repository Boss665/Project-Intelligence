import type { Metadata } from "next";
import { ChatPlansScreen } from "@/components/chat-site/plans";

export const metadata: Metadata = { title: "Plans" };

export default function Page() {
  return <ChatPlansScreen />;
}
