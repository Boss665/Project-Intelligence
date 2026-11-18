import type { Metadata } from "next";
import { CHAT_NAME } from "@/lib/config";

/**
 * The Chat site (chat. subdomain). src/proxy.ts shows these pages at the
 * site's own paths: "/" is the chat, "/plans" its plans, "/login" its sign-in.
 */
export const metadata: Metadata = {
  title: { default: CHAT_NAME, template: `%s · ${CHAT_NAME}` },
  description: "Everyday AI chat from Nightfall: questions, ideas, writing and planning.",
};

export default function ChatSiteLayout({ children }: LayoutProps<"/chat-app">) {
  return children;
}
