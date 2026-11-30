import type { Metadata } from "next";
import { ShopScreen } from "@/components/student/shop";

export const metadata: Metadata = { title: "Points shop" };

export default function Page() {
  return <ShopScreen />;
}
