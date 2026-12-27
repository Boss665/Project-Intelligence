"use client";

import { ArrowUpRight, BookOpen, ShieldCheck, ChartColumn, CreditCard, FileText, KeyRound, Layers, Library, LogOut, Megaphone, MessageCircle, ScrollText, User, Users, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { Brand } from "@/components/brand";
import { TwoFactorDialog } from "@/components/two-factor";
import { getMe, keys, signOut } from "@/lib/api";
import { cn } from "@/lib/cn";
import { CHAT_URL, STUDY_URL } from "@/lib/config";

const NAV: Array<{ href: string; label: string; icon: LucideIcon }> = [
  { href: "/admin/users", label: "Users & access", icon: Users },
  { href: "/admin/providers", label: "Providers & API keys", icon: KeyRound },
  { href: "/admin/tiers", label: "AI tiers", icon: Layers },
  { href: "/admin/prompts", label: "System prompts", icon: ScrollText },
  { href: "/admin/questions", label: "Question bank", icon: Library },
  { href: "/admin/papers", label: "Test papers", icon: FileText },
  { href: "/admin/plans", label: "Plans & limits", icon: CreditCard },
  { href: "/admin/payments", label: "Payments", icon: Wallet },
  { href: "/admin/usage", label: "Usage", icon: ChartColumn },
  { href: "/admin/website", label: "Website", icon: Megaphone },
  { href: "/admin/access", label: "Access log", icon: ShieldCheck },
];

const rowClass =
  "relative flex min-h-11 items-center gap-3 rounded-xl px-3 text-ink/90 whitespace-nowrap transition-colors duration-150 hover:bg-hover hover:text-ink";
const activeRow =
  "bg-selected font-semibold text-ink shadow-[inset_0_1px_0_oklch(1_0_0/0.05)] md:before:absolute md:before:top-3 md:before:bottom-3 md:before:-left-3 md:before:w-[3px] md:before:rounded-r-full md:before:bg-accent";

export function AdminSidebar() {
  const pathname = usePathname();
  const activeRef = useRef<HTMLAnchorElement>(null);

  // On phones the tabs scroll sideways; bring the current one into view.
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pathname]);
  const { data: me } = useSWR(keys.me, getMe);
  const [twoFactorOpen, setTwoFactorOpen] = useState(false);

  return (
    <>
      <nav
        aria-label="Admin"
        className="glass flex shrink-0 flex-col gap-1 border-b border-line p-3 md:sticky md:top-0 md:h-dvh md:w-[252px] md:border-r md:border-b-0"
      >
        <div className="flex min-h-11 items-center justify-between gap-2 pb-1 pl-2 md:pb-2">
          {/* One admin panel for every Nightfall product: Study and the Chat site. */}
          <Brand name="Nightfall" tag="Admin" />
          <button
            type="button"
            aria-label="Sign out"
            onClick={signOut}
            className="flex size-11 items-center justify-center rounded-[10px] text-muted hover:bg-hover hover:text-ink md:hidden"
          >
            <LogOut size={18} aria-hidden="true" />
          </button>
        </div>

        <span className="eyebrow hidden px-3 pt-1 pb-1 text-silver-dim md:block">Manage</span>
        <div className="-mx-3 flex gap-1 overflow-x-auto px-3 pb-1 md:mx-0 md:flex-col md:overflow-visible md:px-0 md:pb-0">
          {NAV.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                ref={active ? activeRef : undefined}
                aria-current={active ? "page" : undefined}
                className={cn(rowClass, active && activeRow)}
              >
                <Icon size={18} className={active ? "text-accent" : "text-muted"} aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>

        <div aria-hidden="true" className="hidden flex-1 md:block" />
        <button type="button" onClick={() => setTwoFactorOpen(true)} className={cn(rowClass, "hidden md:flex")}>
          <KeyRound size={18} className="text-muted" aria-hidden="true" />
          <span className="flex-1 text-left">Two-step sign-in</span>
          <span className="text-xs text-muted">{me?.twoFactor ? "On" : "Off"}</span>
        </button>
        <span className="eyebrow hidden px-3 pt-2 pb-1 text-silver-dim md:block">Open</span>
        <a href={STUDY_URL} className={cn(rowClass, "hidden md:flex")}>
          <BookOpen size={18} className="text-muted" aria-hidden="true" />
          <span className="flex-1">Study</span>
          <ArrowUpRight size={15} className="text-muted" aria-hidden="true" />
        </a>
        <a href={CHAT_URL} className={cn(rowClass, "hidden md:flex")}>
          <MessageCircle size={18} className="text-muted" aria-hidden="true" />
          <span className="flex-1">Chat site</span>
          <ArrowUpRight size={15} className="text-muted" aria-hidden="true" />
        </a>
        <div className="mt-1 hidden min-h-[52px] items-center gap-3 border-t border-line px-2 pt-1 font-medium md:flex">
          <span aria-hidden="true" className="flex size-[34px] items-center justify-center rounded-full bg-[linear-gradient(150deg,var(--color-dusk),var(--color-dusk-deep))] text-ink ring-1 ring-white/15">
            <User size={18} />
          </span>
          <span className="min-w-0 flex-1 truncate">{me?.name ?? "…"}</span>
          <button
            type="button"
            aria-label="Sign out"
            title="Sign out"
            onClick={signOut}
            className="flex size-11 shrink-0 items-center justify-center rounded-[10px] text-muted hover:bg-hover hover:text-ink"
          >
            <LogOut size={18} aria-hidden="true" />
          </button>
        </div>
      </nav>
      <TwoFactorDialog open={twoFactorOpen} onClose={() => setTwoFactorOpen(false)} />
    </>
  );
}
