import type { Metadata } from "next";
import { ChatHome } from "@/components/chat/chat-home";

export const metadata: Metadata = { title: "Chat" };

export default function ChatPage() {
  return <ChatHome kind="general" />;
}
