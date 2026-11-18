import type { Metadata } from "next";
import { SignInForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Recovery sign-in" };

/** The admin's recovery-code sign-in. Not linked from anywhere: DEPLOY.md gives the address. */
export default function Page() {
  return <SignInForm recovery />;
}
