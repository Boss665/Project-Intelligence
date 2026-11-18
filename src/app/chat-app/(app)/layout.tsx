import { StudentSidebar } from "@/components/student/sidebar";

export default function ChatAppLayout({ children }: LayoutProps<"/chat-app">) {
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <StudentSidebar site="chat" />
      <main className="flex min-w-0 flex-1 flex-col">{children}</main>
    </div>
  );
}
