import type { Metadata } from "next";
import { AdminSidebar } from "@/components/admin/sidebar";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s · Admin" },
};

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <AdminSidebar />
      <main className="flex min-w-0 flex-1 flex-col">
        <p className="border-b border-warn-bg bg-warn-bg/40 px-5 py-2 text-[13px] text-warn-ink sm:px-8">
          Sample data: changes reset when the page reloads. Connect the real backend in src/lib/api.ts.
        </p>
        {children}
      </main>
    </div>
  );
}
