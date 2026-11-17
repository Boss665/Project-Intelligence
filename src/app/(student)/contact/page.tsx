import type { Metadata } from "next";
import { ContactScreen } from "@/components/student/contact";

export const metadata: Metadata = { title: "Contact" };

export default function ContactPage() {
  return <ContactScreen />;
}
