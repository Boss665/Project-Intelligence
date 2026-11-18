import type { Metadata } from "next";
import { SignUpForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Sign up" };

export default function Page() {
  return <SignUpForm site="chat" />;
}
