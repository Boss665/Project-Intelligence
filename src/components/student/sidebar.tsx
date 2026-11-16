"use client";

import {
  BookOpen,
  Bookmark,
  ChevronDown,
  ChevronRight,
  CreditCard,
  FileText,
  Folder,
  Globe,
  GraduationCap,
  LogOut,
  Menu,
  PanelLeft,
  ShieldCheck,
  SlidersHorizontal,
  SquarePen,
  User,
  UserPen,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { Brand } from "@/components/brand";
import { ProgressBar } from "@/components/ui/core";
import { getMe, getMyUsage, getPlans, go, keys, signOut } from "@/lib/api";
import { formatReset } from "@/lib/limits";
import { chatStore } from "@/lib/chat-store";
import { cn } from "@/lib/cn";
import { ProfileDialog } from "./profile-dialog";
import { RegionDialog } from "./region-dialog";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

const MAIN_NAV: NavItem[] = [
  { href: "/study", label: "Study", icon: BookOpen },
  { href: "/worksheets", label: "Worksheets", icon: FileText },
  { href: "/tutoring", label: "Tutoring", icon: GraduationCap },
  { href: "/syllabus", label: "Syllabus", icon: Bookmark },
  { href: "/projects", label: "Projects", icon: Folder },
];

const PLANS_ITEM: NavItem = { href: "/plans", label: "Plans", icon: CreditCard };

const rowClass =
  "flex min-h-11 w-full items-center gap-3 rounded-[10px] px-3 text-left text-ink transition-colors duration-150 hover:bg-hover";
const iconButton =
  "flex size-11 shrink-0 items-center justify-center rounded-[10px] text-muted transition-colors duration-150 hover:bg-hover hover:text-ink";

export function StudentSidebar() {
  const pathname = usePathname();
  const { data: me } = useSWR(keys.me, getMe);
  // Parents have their own Family page instead of the study app.
  useEffect(() => {
    if (me?.role === "parent") go("/family");
  }, [me?.role]);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [regionOpen, setRegionOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const closeMobile = () => setMobileOpen(false);
  const newChat = () => {
    chatStore.clear();
    closeMobile();
  };

  const fullNav = (
    <>
      <Link
        href="/"
        onClick={newChat}
        className={cn(rowClass, "mb-2 justify-between border border-line-strong/60 bg-raised font-medium hover:border-silver-dim")}
      >
        <span>New chat</span>
        <SquarePen size={18} aria-hidden="true" />
      </Link>

      {MAIN_NAV.map((item) => (
        <NavLink key={item.href} item={item} active={isActive(item.href)} onNavigate={closeMobile} />
      ))}

      <div aria-hidden="true" className="min-h-6 flex-1" />

      <NavLink item={PLANS_ITEM} active={isActive(PLANS_ITEM.href)} onNavigate={closeMobile} />
      <button
        type="button"
        aria-expanded={settingsOpen}
        onClick={() => setSettingsOpen((o) => !o)}
        className={rowClass}
      >
        <SlidersHorizontal size={18} className="text-muted" aria-hidden="true" />
        <span className="flex-1">Settings</span>
        <ChevronDown
          size={16}
          className={cn("text-muted transition-transform", settingsOpen && "rotate-180")}
          aria-hidden="true"
        />
      </button>
      {settingsOpen && (
        <>
          <button type="button" onClick={() => setProfileOpen(true)} className={cn(rowClass, "pl-[42px] text-sm")}>
            <UserPen size={16} className="text-muted" aria-hidden="true" />
            <span className="flex-1">Profile</span>
            <ChevronRight size={16} className="text-muted" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setRegionOpen(true)} className={cn(rowClass, "pl-[42px] text-sm")}>
            <Globe size={16} className="text-muted" aria-hidden="true" />
            <span className="flex-1">Region &amp; level</span>
            <ChevronRight size={16} className="text-muted" aria-hidden="true" />
          </button>
        </>
      )}

      <AdminLink onNavigate={closeMobile} />
      <UsageMeter />
      <UserRow />
    </>
  );

  return (
    <>
      {/* Phone: top bar with a menu button */}
      <div className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line bg-panel px-3 py-2 md:hidden">
        <Brand />
        <button type="button" aria-label="Open menu" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)} className={iconButton}>
          <Menu size={20} aria-hidden="true" />
        </button>
      </div>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button type="button" aria-label="Close menu" onClick={closeMobile} className="absolute inset-0 bg-black/60" />
          <nav
            aria-label="Main"
            className="absolute inset-y-0 left-0 flex w-[min(300px,85vw)] flex-col gap-1 overflow-y-auto border-r border-line bg-panel p-3"
          >
            <div className="flex items-center justify-between gap-2 pb-2 pl-2">
              <Brand />
              <button type="button" aria-label="Close menu" onClick={closeMobile} className={iconButton}>
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            {fullNav}
          </nav>
        </div>
      )}

      {/* Tablet and up: full sidebar or a slim icon rail */}
      {collapsed ? (
        <nav
          aria-label="Main"
          className="sticky top-0 hidden h-dvh w-[68px] shrink-0 flex-col items-center gap-1 border-r border-line bg-panel p-3 md:flex"
        >
          <button type="button" aria-label="Expand sidebar" onClick={() => setCollapsed(false)} className={iconButton}>
            <PanelLeft size={20} aria-hidden="true" />
          </button>
          <Link
            href="/"
            onClick={newChat}
            aria-label="New chat"
            className={cn(iconButton, "border border-line-strong/60 bg-raised text-ink")}
          >
            <SquarePen size={18} aria-hidden="true" />
          </Link>
          {MAIN_NAV.map((item) => (
            <RailLink key={item.href} item={item} active={isActive(item.href)} />
          ))}
          <div aria-hidden="true" className="flex-1" />
          <RailLink item={PLANS_ITEM} active={isActive(PLANS_ITEM.href)} />
          <button
            type="button"
            aria-label="Settings"
            onClick={() => {
              setCollapsed(false);
              setSettingsOpen(true);
            }}
            className={iconButton}
          >
            <SlidersHorizontal size={18} aria-hidden="true" />
          </button>
          <span aria-hidden="true" className="flex size-11 items-center justify-center rounded-full bg-selected text-silver ring-1 ring-line-strong/60">
            <User size={18} />
          </span>
        </nav>
      ) : (
        <nav
          aria-label="Main"
          className="sticky top-0 hidden h-dvh w-[264px] shrink-0 flex-col gap-1 overflow-y-auto border-r border-line bg-panel p-3 md:flex"
        >
          <div className="flex items-center justify-between gap-2 pb-2 pl-2">
            <Brand />
            <button type="button" aria-label="Collapse sidebar" onClick={() => setCollapsed(true)} className={iconButton}>
              <PanelLeft size={20} aria-hidden="true" />
            </button>
          </div>
          {fullNav}
        </nav>
      )}

      <ProfileDialog open={profileOpen} onClose={() => setProfileOpen(false)} />
      <RegionDialog open={regionOpen} onClose={() => setRegionOpen(false)} />
    </>
  );
}

function NavLink({ item, active, onNavigate }: { item: NavItem; active: boolean; onNavigate?: () => void }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(rowClass, active && "bg-selected font-semibold")}
    >
      <Icon size={18} className={active ? "text-accent" : "text-muted"} aria-hidden="true" />
      <span>{item.label}</span>
    </Link>
  );
}

function RailLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-label={item.label}
      aria-current={active ? "page" : undefined}
      className={cn(iconButton, active && "bg-selected text-accent")}
    >
      <Icon size={18} aria-hidden="true" />
    </Link>
  );
}

function UsageMeter() {
  const { data } = useSWR(keys.myUsage, getMyUsage, { refreshInterval: 60_000 });
  const windows = data?.windows.filter((w) => w.limit > 0) ?? [];
  return (
    <div className="mt-2 flex flex-col gap-2.5 border-t border-line p-3">
      {!data && <span className="text-[13px] text-muted">Usage …</span>}
      {data && windows.length === 0 && <span className="text-[13px] text-muted">No usage limits on your plan</span>}
      {windows.map((w) => {
        const pct = (w.used / w.limit) * 100;
        const full = w.used >= w.limit;
        return (
          <div key={w.window} className="flex flex-col gap-1">
            <div className="flex justify-between gap-2 text-[13px] text-muted">
              <span>{w.label}</span>
              <span className="tabular-nums" title={`${w.used.toLocaleString("en-SG")} of ${w.limit.toLocaleString("en-SG")} tokens`}>
                {full && w.resetsAt ? `Resets ${formatReset(w.resetsAt)}` : `${Math.min(100, Math.round(pct))}% used`}
              </span>
            </div>
            <ProgressBar value={pct} label={`${w.label} usage`} />
          </div>
        );
      })}
    </div>
  );
}

function UserRow() {
  const { data: me } = useSWR(keys.me, getMe);
  const { data: plans } = useSWR(keys.plans, getPlans);
  const plan = plans?.find((p) => p.id === me?.planId);
  return (
    <div className="flex min-h-[52px] items-center gap-3 px-2 font-medium">
      <span aria-hidden="true" className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-selected text-silver ring-1 ring-line-strong/60">
        <User size={18} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{me?.name ?? "…"}</span>
        {plan && (
          <span className="truncate text-xs font-normal text-muted">
            {me?.role === "admin" ? "Admin" : me?.access.kind === "trial" ? `${plan.name} trial` : `${plan.name} plan`}
            {me?.level ? ` · ${me.level}` : ""}
          </span>
        )}
      </span>
      <button type="button" aria-label="Sign out" title="Sign out" onClick={signOut} className={iconButton}>
        <LogOut size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

function AdminLink({ onNavigate }: { onNavigate: () => void }) {
  const { data: me } = useSWR(keys.me, getMe);
  if (me?.role !== "admin") return null;
  return (
    <Link href="/admin" onClick={onNavigate} className={rowClass}>
      <ShieldCheck size={18} className="text-muted" aria-hidden="true" />
      <span>Admin panel</span>
    </Link>
  );
}
