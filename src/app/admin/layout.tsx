import type { Metadata } from "next";
import { AdminGate } from "@/components/admin/gate";
import { AdminSky } from "@/components/admin/admin-sky";
import { AdminSidebar } from "@/components/admin/sidebar";
import { SpendBanner } from "@/components/admin/spend-banner";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s · Admin" },
};

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <AdminSky />
      <AdminGate>
        <div className="flex min-h-dvh flex-col md:flex-row">
          <AdminSidebar />
          <main className="flex min-w-0 flex-1 flex-col">
            <SpendBanner />
            {children}
          </main>
        </div>
      </AdminGate>
    </>
  );
}
