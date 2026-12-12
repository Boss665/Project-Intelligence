import Link from "next/link";
import { cn } from "@/lib/cn";

/** Links to the Terms and the Refund policy, under plans and payment steps. */
export function PolicyLinks({ className }: { className?: string }) {
  return (
    <p className={cn("text-[13px] text-muted", className)}>
      By paying you agree to the{" "}
      <Link href="/terms" className="underline underline-offset-2 hover:text-ink">
        Terms and Conditions
      </Link>{" "}
      and the{" "}
      <Link href="/refunds" className="underline underline-offset-2 hover:text-ink">
        Refund policy
      </Link>
      .
    </p>
  );
}
