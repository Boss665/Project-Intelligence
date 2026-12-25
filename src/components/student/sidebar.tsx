"use client";

import { ArrowUpRight, BookOpen, Bookmark, ChevronDown, ChevronRight, CreditCard, Earth, FileText, Globe, GraduationCap, KeyRound, LifeBuoy, LogOut, Menu, MessageCircle, PanelLeft, ShieldCheck, SlidersHorizontal, SquarePen, Trash2, User, UserPen, UserX, X, Target, Flame, Gem, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Brand } from "@/components/brand";
import { ProgressBar } from "@/components/ui/core";
import { deleteChat, getChat, getMe, getMyUsage, getPoints, go, keys, listChats, signOut, type Site } from "@/lib/api";
import { CHAT_NAME, CHAT_URL, STUDY_URL, WORLD_URL } from "@/lib/config";
import { CHAT_KEEP_DAYS, formatReset } from "@/lib/limits";
import { chatStore, generalChatStore, useChatMessages } from "@/lib/chat-store";
import { cn } from "@/lib/cn";
import { Badge, frameStyle } from "./cosmetics";
import { useMyPlan } from "@/lib/use-plan";
import { DeleteAccountDialog } from "@/components/delete-account";
import { TwoFactorDialog } from "@/components/two-factor";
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
  { href: "/practice", label: "Practice", icon: Target },
  { href: "/tutoring", label: "Tutoring", icon: GraduationCap },
  { href: "/syllabus", label: "Syllabus", icon: Bookmark },
];

const PLANS_ITEM: NavItem = { href: "/plans", label: "Plans", icon: CreditCard };
const CONTACT_ITEM: NavItem = { href: "/contact", label: "Contact", icon: LifeBuoy };

const rowClass =
  "relative flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-ink/90 transition-colors duration-150 hover:bg-hover hover:text-ink";
const activeRow =
  "bg-selected font-semibold text-ink shadow-[inset_0_1px_0_oklch(1_0_0/0.05)] before:absolute before:top-3 before:bottom-3 before:-left-3 before:w-[3px] before:rounded-r-full before:bg-accent";
const iconButton =
  "flex size-11 shrink-0 items-center justify-center rounded-xl text-muted transition-colors duration-150 hover:bg-hover hover:text-ink";
const groupLabel = "eyebrow px-3 pt-3 pb-1 text-silver-dim";

/**
 * The sidebar for Study and for the Chat site. The Chat site has the chat
 * history and account items only; Study has its study tools and a link to
 * the Chat site, where its everyday Chat page moved.
 */
export function StudentSidebar({ site = "study" }: { site?: Site }) {
  const chatSite = site === "chat";
  const brand = chatSite ? <Brand name={CHAT_NAME} accent="var(--color-chat)" /> : <Brand />;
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
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [twoFactorOpen, setTwoFactorOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(true);
  const { tutoring, worldbuilder } = useMyPlan();
  // Tutoring isn't on every plan (not on Light).
  const mainNav = MAIN_NAV.filter((item) => tutoring || item.href !== "/tutoring");

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const closeMobile = () => setMobileOpen(false);
  const newChat = () => {
    (chatSite ? generalChatStore : chatStore).clear();
    closeMobile();
  };

  const fullNav = (
    <>
      <Link
        href="/"
        onClick={newChat}
        className={cn(
          rowClass,
          "mb-1 justify-between border border-line-strong/60 bg-raised font-medium shadow-[inset_0_1px_0_oklch(1_0_0/0.06),0_4px_14px_-6px_oklch(0_0_0/0.5)] hover:border-silver-dim"
        )}
      >
        <span>New chat</span>
        <SquarePen size={18} className="text-accent" aria-hidden="true" />
      </Link>

      {chatSite ? (
        <ChatHistory onNavigate={closeMobile} />
      ) : (
        <a href={CHAT_URL} className={rowClass}>
          <MessageCircle size={18} className="text-muted" aria-hidden="true" />
          <span className="flex-1">Chat</span>
          <span className="text-xs text-muted">New site</span>
          <ArrowUpRight size={15} className="text-muted" aria-hidden="true" />
        </a>
      )}

      {worldbuilder && (
        <a href={WORLD_URL} className={rowClass}>
          <Earth size={18} className="text-muted" aria-hidden="true" />
          <span className="flex-1">Worldbuilder</span>
          <span className="text-xs text-muted">Testing</span>
          <ArrowUpRight size={15} className="text-muted" aria-hidden="true" />
        </a>
      )}

      {!chatSite && (
      <>
      <button
        type="button"
        aria-expanded={toolsOpen}
        onClick={() => setToolsOpen((o) => !o)}
        className={cn(groupLabel, "flex w-full items-center justify-between rounded-lg text-left transition-colors hover:text-ink")}
      >
        <span>Study tools</span>
        <ChevronDown size={14} className={cn("transition-transform", !toolsOpen && "-rotate-90")} aria-hidden="true" />
      </button>
      {toolsOpen &&
        mainNav.map((item) => (
          <NavLink key={item.href} item={item} active={isActive(item.href)} onNavigate={closeMobile} />
        ))}
      </>
      )}

      <div aria-hidden="true" className="min-h-6 flex-1" />

      <span className={groupLabel}>Account</span>
      <NavLink item={PLANS_ITEM} active={isActive(PLANS_ITEM.href)} onNavigate={closeMobile} />
      {chatSite ? (
        <a href={STUDY_URL} className={rowClass}>
          <BookOpen size={18} className="text-muted" aria-hidden="true" />
          <span className="flex-1">Nightfall Study</span>
          <ArrowUpRight size={15} className="text-muted" aria-hidden="true" />
        </a>
      ) : (
        <NavLink item={CONTACT_ITEM} active={isActive(CONTACT_ITEM.href)} onNavigate={closeMobile} />
      )}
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
          {!chatSite && (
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
          <button type="button" onClick={() => setTwoFactorOpen(true)} className={cn(rowClass, "pl-[42px] text-sm")}>
            <KeyRound size={16} className="text-muted" aria-hidden="true" />
            <span className="flex-1">Two-step sign-in</span>
            <span className="text-xs text-muted">{me?.twoFactor ? "On" : "Off"}</span>
          </button>
          {(me?.role === "student" || me?.role === "member") && (
            <button type="button" onClick={() => setDeleteOpen(true)} className={cn(rowClass, "pl-[42px] text-sm")}>
              <UserX size={16} className="text-muted" aria-hidden="true" />
              <span className="flex-1">Delete account</span>
              <ChevronRight size={16} className="text-muted" aria-hidden="true" />
            </button>
          )}
        </>
      )}

      <AdminLink onNavigate={closeMobile} />
      <UsageMeter />
      {!chatSite && <PointsRow onNavigate={closeMobile} />}
      <UserRow />
    </>
  );

  return (
    <>
      {/* Phone: top bar with a menu button */}
      <div className="glass sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line px-3 py-2 md:hidden">
        {brand}
        <button type="button" aria-label="Open menu" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)} className={iconButton}>
          <Menu size={20} aria-hidden="true" />
        </button>
      </div>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button type="button" aria-label="Close menu" onClick={closeMobile} className="absolute inset-0 bg-[oklch(0.09_0.02_275/0.7)] backdrop-blur-sm" />
          <nav
            aria-label="Main"
            className="reveal-down absolute inset-y-0 left-0 flex w-[min(300px,85vw)] flex-col gap-1 overflow-y-auto border-r border-line bg-panel p-3 shadow-[24px_0_64px_oklch(0_0_0/0.5)]"
          >
            <div className="flex items-center justify-between gap-2 pb-2 pl-2">
              {brand}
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
          className="glass sticky top-0 hidden h-dvh w-[68px] shrink-0 flex-col items-center gap-1 border-r border-line p-3 md:flex"
        >
          <button type="button" aria-label="Expand sidebar" onClick={() => setCollapsed(false)} className={iconButton}>
            <PanelLeft size={20} aria-hidden="true" />
          </button>
          <Link
            href="/"
            onClick={newChat}
            aria-label="New chat"
            className={cn(iconButton, "border border-line-strong/60 bg-raised text-accent")}
          >
            <SquarePen size={18} aria-hidden="true" />
          </Link>
          {!chatSite && mainNav.map((item) => (
            <RailLink key={item.href} item={item} active={isActive(item.href)} />
          ))}
          <div aria-hidden="true" className="flex-1" />
          <RailLink item={PLANS_ITEM} active={isActive(PLANS_ITEM.href)} />
          {!chatSite && <RailLink item={CONTACT_ITEM} active={isActive(CONTACT_ITEM.href)} />}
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
          <Avatar size="lg" />
        </nav>
      ) : (
        <nav
          aria-label="Main"
          className="glass sticky top-0 hidden h-dvh w-[268px] shrink-0 flex-col gap-1 overflow-y-auto border-r border-line p-3 md:flex"
        >
          <div className="flex items-center justify-between gap-2 pb-3 pl-2">
            {brand}
            <button type="button" aria-label="Collapse sidebar" onClick={() => setCollapsed(true)} className={iconButton}>
              <PanelLeft size={20} aria-hidden="true" />
            </button>
          </div>
          {fullNav}
        </nav>
      )}

      <ProfileDialog open={profileOpen} onClose={() => setProfileOpen(false)} />
      <RegionDialog open={regionOpen} onClose={() => setRegionOpen(false)} />
      <DeleteAccountDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} role={chatSite ? "member" : "student"} />
      <TwoFactorDialog open={twoFactorOpen} onClose={() => setTwoFactorOpen(false)} />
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
      className={cn(rowClass, active && activeRow)}
    >
      <Icon size={18} className={active ? "text-accent" : "text-muted"} aria-hidden="true" />
      <span>{item.label}</span>
    </Link>
  );
}

/** The Chat site's saved conversations: kept a week, and only so many at once on each plan. */
function ChatHistory({ onNavigate }: { onNavigate: () => void }) {
  const { data } = useSWR(keys.chats, listChats);
  const { mutate } = useSWRConfig();
  const router = useRouter();
  // Re-draw when a chat starts or is loaded, so the open one stays highlighted.
  useChatMessages(generalChatStore);
  const [error, setError] = useState("");
  const chats = data?.chats ?? [];
  if (!data) return null;

  async function open(id: string) {
    setError("");
    try {
      generalChatStore.load(await getChat(id));
      router.push("/");
      onNavigate();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't open that chat.");
      mutate(keys.chats);
    }
  }

  async function remove(id: string) {
    setError("");
    try {
      await deleteChat(id);
      if (generalChatStore.chatId() === id) generalChatStore.clear();
    } finally {
      mutate(keys.chats);
    }
  }

  return (
    <div className="flex flex-col gap-0.5 pb-1">
      <span className="flex justify-between gap-2 px-3 pt-1 text-xs text-muted" title={`Chats are kept ${CHAT_KEEP_DAYS} days after the last message`}>
        <span>Recent chats</span>
        <span className="tabular-nums">
          {chats.length} of {data.limit}
        </span>
      </span>
      {chats.length === 0 && <span className="px-3 py-1 text-[13px] text-muted">Nothing saved yet</span>}
      {chats.map((c) => (
        <div key={c.id} className="group flex items-center rounded-xl hover:bg-hover">
          <button
            type="button"
            onClick={() => open(c.id)}
            className={cn(
              "min-h-10 min-w-0 flex-1 truncate rounded-xl pr-1 pl-3 text-left text-sm text-ink/90 hover:text-ink",
              generalChatStore.chatId() === c.id && "font-semibold text-ink"
            )}
          >
            {c.title}
          </button>
          <button
            type="button"
            aria-label={`Delete chat: ${c.title}`}
            title="Delete chat"
            onClick={() => remove(c.id)}
            className="flex size-10 shrink-0 items-center justify-center rounded-xl text-muted transition-colors hover:text-ink md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        </div>
      ))}
      {error && <span className="px-3 text-[13px] text-danger">{error}</span>}
    </div>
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

/** How much of each usage limit is gone. Worldbuilder shows it too, where the Plans page is on Study. */
export function UsageMeter({ plansUrl = "" }: { plansUrl?: string }) {
  const { data } = useSWR(keys.myUsage, getMyUsage, { refreshInterval: 60_000 });
  const windows = data?.windows.filter((w) => w.limit > 0) ?? [];
  return (
    <div className="surface mt-3 flex flex-col gap-2.5 rounded-xl border border-line p-3">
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
      {windows.some((w) => w.boost) && <span className="text-xs text-accent">Your AI boost is adding to these limits</span>}
      {windows.some((w) => w.window !== "total" && w.used >= w.limit) && (
        <Link href={`${plansUrl}/plans#resets`} className="text-xs text-accent underline-offset-2 hover:underline">
          Use a limit reset
        </Link>
      )}
    </div>
  );
}

/** A student's points and equipped cosmetics; nothing for other roles. */
function useMyPoints() {
  const { data: me } = useSWR(keys.me, getMe);
  // Admins see them too: they have unlimited points to playtest the shop and games.
  return useSWR(me?.role === "student" || me?.role === "admin" ? keys.points : null, getPoints, { refreshInterval: 120_000 }).data;
}

/** Points and the streak, linking to the shop. */
function PointsRow({ onNavigate }: { onNavigate: () => void }) {
  const points = useMyPoints();
  if (!points) return null;
  const { current, today } = points.streak;
  return (
    <Link
      href="/practice/shop"
      onClick={onNavigate}
      className="mt-2 flex min-h-11 items-center gap-3 rounded-xl border border-line px-3 text-[13px] text-ink/90 transition-colors duration-150 hover:bg-hover"
      aria-label={`${points.unlimited ? "Unlimited" : points.balance} points, ${current}-day streak. Open the shop`}
    >
      <Gem size={16} className="text-accent" aria-hidden="true" />
      <span className="font-semibold tabular-nums">{points.unlimited ? "Unlimited" : points.balance.toLocaleString("en-SG")}</span>
      <span className="text-muted">points</span>
      <span className="flex-1" />
      <span className={cn("inline-flex items-center gap-1 tabular-nums", today ? "text-ink" : "text-muted")} title={today ? "Streak kept today" : "Practise today to keep your streak"}>
        <Flame size={15} className={today ? "text-[oklch(0.78_0.16_55)]" : "text-muted"} aria-hidden="true" /> {current}
      </span>
    </Link>
  );
}

/** The signed-in person's initials on a dusk disc. */
function Avatar({ size = "md" }: { size?: "md" | "lg" }) {
  const { data: me } = useSWR(keys.me, getMe);
  const points = useMyPoints();
  const initials =
    me?.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") ?? "";
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-[linear-gradient(150deg,var(--color-dusk),var(--color-dusk-deep))] font-display text-[13px] font-semibold text-ink ring-1 ring-white/15",
        size === "lg" ? "size-11" : "size-[34px]"
      )}
      style={frameStyle(points?.cosmetics.accent, points?.cosmetics.frame)}
    >
      {initials || <User size={16} />}
    </span>
  );
}

function UserRow() {
  const { data: me } = useSWR(keys.me, getMe);
  const worn = useMyPoints()?.cosmetics;
  const title = worn?.title;
  const { plan } = useMyPlan();
  return (
    <div className="mt-1 flex min-h-[52px] items-center gap-3 px-2 font-medium">
      <Avatar />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate">{me?.name ?? "…"}</span>
          <Badge value={worn?.badge} />
        </span>
        {plan && (
          <span className="truncate text-xs font-normal text-muted">
            {me?.role === "admin" ? "Admin" : me?.access.kind === "trial" ? (plan.id === "trial" ? "Free trial" : `${plan.name} trial`) : `${plan.name} plan`}
            {me?.level ? ` · ${me.level}` : ""}
          </span>
        )}
        {title && <span className="truncate text-xs font-medium text-accent">{title}</span>}
      </span>
      <button type="button" aria-label="Sign out" title="Sign out" onClick={signOut} className={iconButton}>
        <LogOut size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * The admin panel is on its own site (home.); /admin is sent there by
 * src/proxy.ts, or served here on your own computer. Each site has its own
 * sign-in, so the admin signs in there too.
 */
function AdminLink({ onNavigate }: { onNavigate: () => void }) {
  const { data: me } = useSWR(keys.me, getMe);
  if (me?.role !== "admin") return null;
  return (
    <a href="/admin" onClick={onNavigate} className={rowClass}>
      <ShieldCheck size={18} className="text-muted" aria-hidden="true" />
      <span className="flex-1">Admin panel</span>
      <ArrowUpRight size={15} className="text-muted" aria-hidden="true" />
    </a>
  );
}
