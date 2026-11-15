import type { Metadata } from "next";
import { UsersScreen } from "@/components/admin/users";

export const metadata: Metadata = { title: "Users & access" };

export default function Page() {
  return <UsersScreen />;
}
