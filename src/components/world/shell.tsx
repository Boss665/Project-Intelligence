"use client";

import { ArrowUpRight, BookOpen, ChevronDown, KeyRound, LogOut, MessageCircle, ShieldCheck, UserX } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import useSWR from "swr";
import { Brand, BrandMark } from "@/components/brand";
import { DeleteAccountDialog } from "@/components/delete-account";
import { UsageMeter } from "@/components/student/sidebar";
import { TwoFactorDialog } from "@/components/two-factor";
import { Button, buttonClass, ErrorNote, LoadingRows, Page } from "@/components/ui/core";
import { getMe, getPlans, keys, signOut } from "@/lib/api";
import { CHAT_URL, STUDY_URL, WORLD_NAME } from "@/lib/config";
import { cn } from "@/lib/cn";
import { useMyPlan } from "@/lib/use-plan";
import { anythingUnsaved, saveEverything } from "./autosave";
import { useDismiss, useUnsavedWarning } from "./use-world";

const WORLD_COLOR = "var(--color-world)";

/**
 * The frame around every Worldbuilder screen: a bar with the brand, the open
 * world's name and tabs, and the account menu, with `actions` beside it. `fill` keeps the screen to the
 * window's height, for the map and the timeline, which scroll by themselves.
 */
export function WorldShell({ name, tabs, actions, fill = false, children }: { name?: ReactNode; tabs?: ReactNode; actions?: ReactNode; fill?: boolean; children: ReactNode }) {
  useUnsavedWarning(anythingUnsaved);
  // Leaving for another app or tab is a good moment to save; on a phone it can be the last one.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") saveEverything();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, []);
  return (
    <div className={cn("flex flex-col", fill ? "h-dvh" : "min-h-dvh")}>
      <header className="glass sticky top-0 z-30 border-b border-line">
        <div className="mx-auto flex h-15 w-full max-w-[1320px] items-center gap-3 px-3 sm:px-5">
          {name ? (
            <>
              <Link href="/" aria-label="All worlds" title="All worlds" className="flex size-11 shrink-0 items-center justify-center rounded-xl transition-colors duration-150 hover:bg-hover">
                <BrandMark className="size-8" accent={WORLD_COLOR} />
              </Link>
              <div className="min-w-0 flex-1">{name}</div>
              <div className="hidden lg:block">{tabs}</div>
            </>
          ) : (
            <Link href="/" className="mr-auto rounded-xl py-1.5 pr-3 pl-1.5">
              <Brand name={WORLD_NAME} accent={WORLD_COLOR} />
            </Link>
          )}
          <div className="flex shrink-0 items-center">
            {actions}
            <AccountMenu />
          </div>
        </div>
        {tabs && <div className="overflow-x-auto border-t border-line px-3 [scrollbar-width:none] lg:hidden">{tabs}</div>}
      </header>
      <main className={cn("flex min-w-0 flex-1 flex-col", fill && "min-h-0")}>
        <Gate>{children}</Gate>
      </main>
    </div>
  );
}

/** Lets in the admin and testers; anyone else is told it isn't open yet. The server checks too. */
function Gate({ children }: { children: ReactNode }) {
  const { data: me, error: meError } = useSWR(keys.me, getMe);
  const { data: plans, error: plansError } = useSWR(keys.plans, getPlans);
  const { worldbuilder } = useMyPlan();
  if (worldbuilder) return children;
  const failed = meError ?? plansError;
  if (!me || !plans) {
    return (
      <Page>
        {failed ? <ErrorNote>{failed instanceof Error ? failed.message : "Couldn't load your account."} Reload the page to try again.</ErrorNote> : <LoadingRows count={3} />}
      </Page>
    );
  }
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-5 py-16">
      <div className="rise-in flex max-w-[460px] flex-col items-center gap-4 text-center">
        <BrandMark className="mark-rise size-12" accent={WORLD_COLOR} />
        <h1 className="font-display text-[clamp(26px,4vw,34px)] leading-[1.1] font-semibold text-balance">Worldbuilder is in private testing</h1>
        <p className="text-muted">Your account isn&apos;t in the test group yet. Everything else on it works as usual.</p>
        <div className="flex flex-wrap justify-center gap-2 pt-1">
          <a href={me.role === "member" ? CHAT_URL : STUDY_URL} className={buttonClass("primary")}>
            {me.role === "member" ? "Go to Nightfall Chat" : "Go to Nightfall Study"}
          </a>
          <Button onClick={signOut}>Sign out</Button>
        </div>
      </div>
    </div>
  );
}

const itemClass = "flex min-h-11 w-full items-center gap-3 rounded-[10px] px-2.5 text-left text-sm text-ink/90 transition-colors duration-150 hover:bg-hover hover:text-ink";

function AccountMenu() {
  const { data: me } = useSWR(keys.me, getMe);
  const { plan } = useMyPlan();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<"two-step" | "delete" | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useDismiss(open, wrapRef, () => setOpen(false));

  const show = (which: "two-step" | "delete") => {
    setOpen(false);
    setDialog(which);
  };
  const initials = me?.name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") ?? "";

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        aria-label="Your account"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 items-center gap-1 rounded-xl px-1.5 text-muted transition-colors duration-150 hover:bg-hover hover:text-ink"
      >
        <span
          aria-hidden="true"
          className="flex size-[34px] items-center justify-center rounded-full bg-[linear-gradient(150deg,var(--color-dusk),var(--color-dusk-deep))] font-display text-[13px] font-semibold text-ink ring-1 ring-white/15"
        >
          {initials}
        </span>
        <ChevronDown size={14} className={cn("transition-transform duration-150", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open && (
        <div id={menuId} className="absolute top-[calc(100%+6px)] right-0 flex max-h-[calc(100dvh-80px)] w-[290px] max-w-[calc(100vw-24px)] flex-col gap-0.5 overflow-y-auto rounded-[14px] border border-line-strong/50 bg-raised p-2 shadow-[0_12px_32px_oklch(0_0_0/0.5)]">
          <div className="flex flex-col px-2.5 pt-1.5">
            <span className="truncate font-medium">{me?.name}</span>
            {plan && <span className="text-xs text-muted">{me?.role === "admin" ? "Admin" : `${plan.name} plan`}</span>}
          </div>
          <div className="pb-2">
            <UsageMeter plansUrl={STUDY_URL} />
          </div>
          {me?.role === "admin" && (
            <a href="/admin" className={itemClass}>
              <ShieldCheck size={17} className="text-muted" aria-hidden="true" />
              <span className="flex-1">Admin panel</span>
              <ArrowUpRight size={15} className="text-muted" aria-hidden="true" />
            </a>
          )}
          <a href={STUDY_URL} className={itemClass}>
            <BookOpen size={17} className="text-muted" aria-hidden="true" />
            <span className="flex-1">Nightfall Study</span>
            <ArrowUpRight size={15} className="text-muted" aria-hidden="true" />
          </a>
          <a href={CHAT_URL} className={itemClass}>
            <MessageCircle size={17} className="text-muted" aria-hidden="true" />
            <span className="flex-1">Nightfall Chat</span>
            <ArrowUpRight size={15} className="text-muted" aria-hidden="true" />
          </a>
          <button type="button" onClick={() => show("two-step")} className={itemClass}>
            <KeyRound size={17} className="text-muted" aria-hidden="true" />
            <span className="flex-1">Two-step sign-in</span>
            <span className="text-xs text-muted">{me?.twoFactor ? "On" : "Off"}</span>
          </button>
          {(me?.role === "student" || me?.role === "member") && (
            <button type="button" onClick={() => show("delete")} className={itemClass}>
              <UserX size={17} className="text-muted" aria-hidden="true" />
              Delete account
            </button>
          )}
          <button type="button" onClick={signOut} className={itemClass}>
            <LogOut size={17} className="text-muted" aria-hidden="true" />
            Sign out
          </button>
        </div>
      )}
      <TwoFactorDialog open={dialog === "two-step"} onClose={() => setDialog(null)} />
      <DeleteAccountDialog open={dialog === "delete"} onClose={() => setDialog(null)} role="world" />
    </div>
  );
}
