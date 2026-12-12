import Link from "next/link";
import { Brand } from "@/components/brand";

/** The Terms and the Refund policy: open to everyone, on every site. */
export default function LegalLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex w-full max-w-[760px] items-center justify-between gap-4 px-5 pt-8 sm:px-8">
        <Brand />
        <nav aria-label="Policies" className="flex gap-4 text-[14px] text-muted">
          <Link href="/terms" className="hover:text-ink">
            Terms
          </Link>
          <Link href="/refunds" className="hover:text-ink">
            Refunds
          </Link>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-[760px] px-5 py-10 sm:px-8">{children}</main>
    </div>
  );
}
