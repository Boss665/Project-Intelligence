import type { Metadata } from "next";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  FileText,
  GraduationCap,
  MessagesSquare,
  ShieldCheck,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Fragment, Suspense, type CSSProperties, type ReactNode } from "react";
import { BrandMark } from "@/components/brand";
import { NightSky } from "@/components/night-sky";
import { ShootingStars } from "@/components/shooting-stars";
import { AnnouncementBanner } from "@/components/site/announcement-banner";
import { ArtStage, BackToStars, Constellation, LightspeedButton } from "@/components/site/motion";
import { ContourMap, HexRadar } from "@/components/site/product-art";
import { StudyPreview } from "@/components/site/study-preview";
import { WaitlistForm } from "@/components/site/waitlist-form";
import { WarpField } from "@/components/site/warp-field";
import { buttonClass } from "@/components/ui/core";
import { cn } from "@/lib/cn";
import { APP_NAME, CHAT_NAME, CHAT_URL, COMPANY_NAME, MAIN_DOMAIN, STUDY_URL, testLaunch } from "@/lib/config";

/** During the test launch Study covers Primary only, and accounts are asked for by email. */
const TEST = testLaunch();
const STUDY_LEVELS = TEST ? "Primary 1 to 6, with Secondary and JC coming soon" : "Primary 1 to JC 2";
const ASK = TEST ? "Request access" : "Ask for an account";

export const metadata: Metadata = {
  title: { absolute: `${COMPANY_NAME}: Study, Worldbuilder and Tactical Simulator` },
  description:
    `Nightfall builds focused AI tools. Nightfall Chat is open, Nightfall Study has a waitlist for students in Singapore, Worldbuilder is in testing and Tactical Simulator is coming soon.`,
};

/*
  The main website, shown at the root of the main domain (see src/proxy.ts).
  Layout: a night-sky hero with the warp starfield, then one card per
  product: Study across the full width, the two coming products side by side.

  Motion (see components/site/motion.tsx): the starfield steers with the
  mouse and can jump back to lightspeed; the headline rises word by word
  with a comet under "lightspeed"; the product constellation draws itself
  on scroll; the Study chat plays out; the product maps come alive and tilt.
*/

const PRODUCTS = [
  { name: "Study", status: "Waitlist", host: `app.${MAIN_DOMAIN}`, colour: "var(--color-accent)", href: "#study" },
  { name: "Chat", status: "Open", host: `chat.${MAIN_DOMAIN}`, colour: "var(--color-chat)", href: "#chat" },
  { name: "Worldbuilder", status: "In testing", host: `worldbuilder.${MAIN_DOMAIN}`, colour: "var(--color-world)", href: "#worldbuilder" },
  { name: "Tactical Simulator", status: "Coming soon", host: `tactical.${MAIN_DOMAIN}`, colour: "var(--color-tactical)", href: "#tactical" },
];

const STUDY_FEATURES: Array<{ icon: LucideIcon; title: string; text: string }> = [
  { icon: MessagesSquare, title: "Chat", text: "An AI tutor that follows the MOE syllabus for your level." },
  { icon: BookOpen, title: "Study sets", text: "Paste notes or upload a file; get flashcards or a quiz." },
  { icon: FileText, title: "Worksheets", text: "MCQ to structured questions, as PDF or Word, with answers." },
  { icon: GraduationCap, title: "Tutoring", text: "Hard questions worked through one step at a time." },
];

const FAMILY_POINTS: Array<{ icon: LucideIcon; title: string; text: string }> = [
  {
    icon: Users,
    title: "Parent accounts",
    text: "Add your children, see their trial and how much they use, and choose their plan.",
  },
  {
    icon: Wallet,
    title: TEST ? "Free trial, payments later" : "Free trial, then PayNow",
    text: TEST
      ? "Every student starts with a free trial. Payments open after the test launch, by PayNow with a reference code."
      : "Every student starts with a free trial. After that, pay by PayNow with a reference code.",
  },
  {
    icon: ShieldCheck,
    title: "Checked sign-ups",
    text: "A person approves every new account before it can use the AI.",
  },
];

export default function SitePage() {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <SiteHeader />
      <Suspense>
        <AnnouncementBanner />
      </Suspense>
      <main className="flex flex-col">
        <Hero />
        <Products />
        <Families />
      </main>
      <SiteFooter />
    </div>
  );
}

/* ---------- Header ---------- */

function SiteHeader() {
  return (
    <header className="glass sticky top-0 z-30 border-b border-white/[0.06]">
      <div className="mx-auto flex h-16 w-full max-w-[1180px] items-center justify-between gap-4 px-5 sm:px-8">
        <a href="#top" className="flex items-center gap-2.5">
          <BrandMark className="size-8" />
          <span className="font-display text-[16px] font-semibold [font-stretch:112%]">Nightfall</span>
        </a>
        <nav aria-label="Main" className="flex items-center gap-1 sm:gap-2">
          <a href="#products" className="hidden rounded-lg px-3 py-2 text-[14px] text-muted transition-colors hover:text-ink sm:block">
            Products
          </a>
          <a href="#families" className="hidden rounded-lg px-3 py-2 text-[14px] text-muted transition-colors hover:text-ink sm:block">
            For families
          </a>
          <a href={`${STUDY_URL}/login`} className={cn(buttonClass("ghost", "sm"), "min-h-10")}>
            Sign in
          </a>
        </nav>
      </div>
    </header>
  );
}

/* ---------- Hero ---------- */

function Hero() {
  return (
    <section id="top" className="relative isolate overflow-hidden border-b border-line">
      <NightSky stars={40} seed={3} horizon={0.86} className="absolute inset-0 -z-20 size-full" />
      <WarpField className="absolute inset-0 -z-10 size-full [mask-image:linear-gradient(to_bottom,black_62%,transparent_84%)]" />
      <ShootingStars className="-z-10 [mask-image:linear-gradient(to_bottom,black_55%,transparent_80%)]" minGap={3500} maxGap={7500} />
      <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-10 px-5 pt-20 pb-20 sm:px-8 sm:pt-28 sm:pb-24">
        <div className="flex max-w-[800px] flex-col gap-6">
          <HeroHeading />
          <p className="rise-in max-w-[58ch] text-[17px] leading-relaxed text-ink/80 [--i:5] sm:text-[18.5px]">
            Nightfall makes focused AI tools that do one job well. Chat is open, Study has a waitlist for students in Singapore,
            Worldbuilder is in testing and Tactical Simulator is on its way.
          </p>
          <div className="rise-in flex flex-wrap gap-3 pt-2 [--i:6]">
            <a href="#waitlist" className={cn(buttonClass("primary"), "min-h-12 px-5 text-[15.5px]")}>
              Join the Study waitlist
              <ArrowRight size={18} aria-hidden="true" />
            </a>
            <a href="#products" className={cn(buttonClass("ghost"), "glass min-h-12 px-5 text-[15.5px]")}>
              See all products
            </a>
          </div>
        </div>

        {/* The product line-up, like a departures board. */}
        <div className="rise-in flex flex-col gap-3 [--i:7]">
          <ul className="grid gap-px overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.06] sm:grid-cols-2 lg:grid-cols-4">
            {PRODUCTS.map((product) => (
              <li key={product.name} className="glass">
                <a href={product.href} className="group flex h-full flex-col gap-1.5 px-5 py-4 transition-colors hover:bg-white/[0.03]">
                  <span className="flex items-center justify-between gap-3">
                    <span className="font-display text-[16px] font-semibold">{product.name}</span>
                    <StatusLight colour={product.colour} live={product.status !== "Coming soon"}>
                      {product.status}
                    </StatusLight>
                  </span>
                  <span className="truncate font-mono text-[12px] text-muted">{product.host}</span>
                </a>
              </li>
            ))}
          </ul>
          <LightspeedButton className="self-end" />
        </div>
      </div>
    </section>
  );
}

const HEADLINE = ["Learn,", "imagine", "and", "plan", "at"];

/** The headline rises word by word; a comet streaks under "lightspeed" as the warp settles. */
function HeroHeading() {
  return (
    <h1 className="font-display text-[clamp(40px,7.4vw,84px)] leading-[0.98] font-semibold text-balance [font-stretch:122%]">
      {HEADLINE.map((word, i) => (
        <Fragment key={word}>
          <span className="word-mask">
            <span className="word-rise" style={{ "--w": i } as CSSProperties}>
              {word}
            </span>
          </span>{" "}
        </Fragment>
      ))}
      <span className="relative inline-block whitespace-nowrap">
        <span className="word-mask">
          <span className="word-rise" style={{ "--w": HEADLINE.length } as CSSProperties}>
            <span className="text-accent">lightspeed</span>.
          </span>
        </span>
        <svg
          viewBox="0 0 300 20"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-[0.16em] left-0 h-[0.22em] w-[calc(100%-0.4em)] overflow-visible"
        >
          <defs>
            <linearGradient id="comet" x1="0" x2="300" y1="0" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="oklch(0.97 0.01 260)" stopOpacity="0" />
              <stop offset="0.55" stopColor="oklch(0.97 0.01 260)" stopOpacity="0.5" />
              <stop offset="1" stopColor="oklch(0.97 0.03 85)" stopOpacity="1" />
            </linearGradient>
          </defs>
          <path
            className="comet-trail"
            d="M2 16Q150 2 298 9"
            pathLength={1}
            fill="none"
            stroke="url(#comet)"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </svg>
        <span
          aria-hidden="true"
          className="comet-head pointer-events-none absolute right-[0.4em] -bottom-[0.1em] size-[0.1em] min-h-2 min-w-2 translate-x-1/2 translate-y-1/4 rounded-full bg-[oklch(0.99_0.02_85)] shadow-[0_0_12px_4px_oklch(0.95_0.06_85/0.6)]"
        />
      </span>
    </h1>
  );
}

function StatusLight({ colour, live, children }: { colour: string; live: boolean; children: ReactNode }) {
  return (
    <span className="eyebrow flex items-center gap-2 text-[10.5px] text-muted">
      <span className="relative flex size-2">
        {live && <span className="absolute inset-0 animate-ping rounded-full opacity-60 motion-reduce:hidden" style={{ background: colour }} />}
        <span
          className="relative size-2 rounded-full"
          style={live ? { background: colour } : { boxShadow: `inset 0 0 0 1.5px ${colour}` }}
        />
      </span>
      {children}
    </span>
  );
}

/* ---------- Products ---------- */

function Products() {
  return (
    <section id="products" className="relative scroll-mt-16">
      <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-10 px-5 py-20 sm:px-8 sm:py-28">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeading title="Every tool, one night sky.">
            Each product has its own address under {MAIN_DOMAIN}, and one account works on all of them. Chat is open, Study has a waitlist, Worldbuilder is in testing and Tactical Simulator is being built.
          </SectionHeading>
          <Constellation className="shrink-0 self-center lg:-mb-2 lg:self-end" />
        </div>

        <StudyCard />
        <ChatCard />

        <div className="grid gap-5 lg:grid-cols-2">
          <ProductCard
            status="In testing"
            listTitle="Being tested"
            id="worldbuilder"
            name="Worldbuilder"
            host={`worldbuilder.${MAIN_DOMAIN}`}
            colour="var(--color-world)"
            art={<ContourMap />}
            summary="Build settings for stories and games with an AI that keeps track of your world: its maps, peoples, histories and rules."
            points={["Maps with regions, routes and landmarks", "A wiki the AI checks for contradictions", "Timelines, storyboards and writing"]}
          />
          <ProductCard
            status="Coming soon"
            listTitle="Planned"
            id="tactical"
            name="Tactical Simulator"
            host={`tactical.${MAIN_DOMAIN}`}
            colour="var(--color-tactical)"
            art={<HexRadar />}
            summary="Set up a scenario on a hex map, play it turn by turn against an AI opponent, then replay every move to see what worked."
            points={["Hex maps with terrain and line of sight", "An AI opponent that adapts to your plan", "Turn-by-turn replays and after-action notes"]}
          />
        </div>
      </div>
    </section>
  );
}

function SectionHeading({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex max-w-[640px] flex-col gap-4">
      <h2 className="font-display text-[clamp(30px,4.4vw,48px)] leading-[1.04] font-semibold text-balance">{title}</h2>
      <p className="text-[16.5px] leading-relaxed text-muted">{children}</p>
    </div>
  );
}

function StudyCard() {
  return (
    <article
      id="study"
      className="surface relative scroll-mt-24 overflow-hidden rounded-[28px] border border-line"
    >
      <div aria-hidden="true" className="pointer-events-none absolute -top-40 -left-40 size-[520px] rounded-full bg-[radial-gradient(closest-side,oklch(0.84_0.145_80/0.12),transparent)]" />
      <div className="relative grid gap-10 p-6 sm:p-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)] lg:gap-12 lg:p-12">
        <div className="flex flex-col gap-7">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <BrandMark className="size-11" />
              <div className="flex flex-col">
                <h3 className="font-display text-[26px] leading-tight font-semibold">{APP_NAME}</h3>
                <span className="font-mono text-[12px] text-muted">app.{MAIN_DOMAIN}</span>
              </div>
              <span className="ml-auto">
                <StatusLight colour="var(--color-accent)" live>
                  Waitlist
                </StatusLight>
              </span>
            </div>
            <p className="max-w-[52ch] text-[16.5px] leading-relaxed text-ink/85">
              An AI study partner for Singapore students, {STUDY_LEVELS}. It knows the syllabus for each level, explains things
              step by step, and turns your notes into practice.
            </p>
          </div>
          <ul className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
            {STUDY_FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft/60 text-accent-ink ring-1 ring-accent/20">
                  <Icon size={17} aria-hidden="true" />
                </span>
                <span className="flex flex-col gap-0.5">
                  <span className="font-medium">{title}</span>
                  <span className="text-[14px] leading-snug text-muted">{text}</span>
                </span>
              </li>
            ))}
          </ul>
          <div id="waitlist" className="flex scroll-mt-24 flex-col gap-3 pt-1">
            <WaitlistForm />
            <p className="text-[14px] text-muted">
              Already have an account?{" "}
              <a href={`${STUDY_URL}/login`} className="font-medium text-ink underline underline-offset-4">
                Sign in
              </a>
            </p>
          </div>
        </div>
        <StudyPreview />
      </div>
    </article>
  );
}

const CHAT_POINTS = ["Questions, explanations and everyday advice", "Drafts of messages, emails and stories", "Your recent chats, kept for a week"];

/** The Chat site: open, so it has buttons, but no product art. */
function ChatCard() {
  return (
    <article id="chat" className="surface relative flex scroll-mt-24 flex-col gap-6 overflow-hidden rounded-[24px] border border-line p-6 sm:p-8 lg:flex-row lg:items-center lg:gap-10">
      <div className="flex flex-1 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <BrandMark className="size-10" accent="var(--color-chat)" />
          <div className="flex flex-col">
            <h3 className="font-display text-[24px] leading-tight font-semibold">{CHAT_NAME}</h3>
            <span className="font-mono text-[12px] text-muted">chat.{MAIN_DOMAIN}</span>
          </div>
          <span className="ml-auto">
            <StatusLight colour="var(--color-chat)" live>
              Open
            </StatusLight>
          </span>
        </div>
        <p className="max-w-[56ch] text-[15.5px] leading-relaxed text-ink/85">
          Everyday AI chat for anything that isn&apos;t homework. Same account and plans as Study.
        </p>
        <ul className="flex flex-col gap-2">
          {CHAT_POINTS.map((point) => (
            <li key={point} className="flex items-start gap-2.5 text-[14.5px] text-ink/85">
              <span aria-hidden="true" className="mt-[7px] size-1.5 shrink-0 rotate-45 bg-[var(--color-chat)]" />
              {point}
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-wrap gap-3 lg:flex-col">
        <a href={CHAT_URL} className={cn(buttonClass("primary"), "min-h-12 px-5")}>
          Open {CHAT_NAME}
          <ArrowRight size={18} aria-hidden="true" />
        </a>
        <a href={`${CHAT_URL}/signup`} className={cn(buttonClass("ghost"), "min-h-12 px-5")}>
          {ASK}
        </a>
      </div>
    </article>
  );
}

/** A product that can't be opened from here yet. */
function ProductCard({
  status,
  listTitle,
  id,
  name,
  host,
  colour,
  art,
  summary,
  points,
}: {
  status: string;
  listTitle: string;
  id: string;
  name: string;
  host: string;
  colour: string;
  art: ReactNode;
  summary: string;
  points: string[];
}) {
  return (
    <article id={id} className="surface group relative flex scroll-mt-24 flex-col overflow-hidden rounded-[24px] border border-line">
      <div className="relative h-[220px] overflow-hidden border-b border-line bg-[oklch(0.13_0.024_275)] sm:h-[240px]">
        <ArtStage className="absolute inset-0">{art}</ArtStage>
        <span
          className="eyebrow glass absolute top-4 left-4 rounded-full border px-3 py-1.5 text-[10.5px]"
          style={{ borderColor: `color-mix(in oklch, ${colour} 45%, transparent)`, color: colour }}
        >
          {status}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-5 p-6 sm:p-8">
        <div className="flex flex-col gap-1">
          <h3 className="flex items-center gap-2.5 font-display text-[24px] leading-tight font-semibold">
            <BrandMark className="size-8" accent={colour} />
            {name}
          </h3>
          <span className="font-mono text-[12px] text-muted">{host}</span>
        </div>
        <p className="text-[15.5px] leading-relaxed text-ink/85">{summary}</p>
        <div className="mt-auto flex flex-col gap-2.5 border-t border-line pt-5">
          <span className="eyebrow text-[10.5px] text-silver-dim">{listTitle}</span>
          <ul className="flex flex-col gap-2">
            {points.map((point) => (
              <li key={point} className="flex items-start gap-2.5 text-[14.5px] text-ink/85">
                <span aria-hidden="true" className="mt-[7px] size-1.5 shrink-0 rotate-45" style={{ background: colour }} />
                {point}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </article>
  );
}

/* ---------- For families ---------- */

function Families() {
  return (
    <section id="families" className="relative scroll-mt-16 overflow-hidden border-t border-line">
      <div className="starfield pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
      <div className="relative mx-auto grid w-full max-w-[1180px] gap-10 px-5 py-20 sm:px-8 sm:py-24 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16">
        <SectionHeading title="Made for how Singapore families study.">
          {TEST ? "Nightfall Study starts with Primary 1 to 6, with Secondary and JC coming soon." : "Nightfall Study covers Primary, Secondary and JC levels."}{" "}
          Its Primary prompts follow the PSLE formats for English, Maths and Science.
        </SectionHeading>
        <ul className="flex flex-col divide-y divide-line self-end">
          {FAMILY_POINTS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-4 py-5 first:pt-0 last:pb-0">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-raised text-silver ring-1 ring-line">
                <Icon size={18} aria-hidden="true" />
              </span>
              <span className="flex flex-col gap-1">
                <span className="font-display text-[17px] font-semibold">{title}</span>
                <span className="text-[15px] leading-relaxed text-muted">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ---------- Footer ---------- */

function SiteFooter() {
  return (
    <footer className="relative overflow-hidden border-t border-line">
      <div aria-hidden="true" className="horizon-rule absolute inset-x-0 top-0" />
      <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-10 px-5 py-14 sm:px-8">
        <div className="flex flex-wrap items-start justify-between gap-10">
          <div className="flex max-w-[340px] flex-col gap-3">
            <span className="flex items-center gap-2.5">
              <BrandMark className="size-8" />
              <span className="font-display text-[16px] font-semibold [font-stretch:112%]">Nightfall</span>
            </span>
            <p className="text-[14px] leading-relaxed text-muted">Focused AI tools for learning, imagining and planning.</p>
            <BackToStars />
          </div>
          <nav aria-label="Products" className="flex flex-col gap-2.5 text-[14px]">
            <span className="eyebrow text-[10.5px] text-silver-dim">Products</span>
            <a href={STUDY_URL} className="inline-flex items-center gap-1.5 text-ink/90 transition-colors hover:text-accent">
              {APP_NAME}
              <ArrowUpRight size={14} aria-hidden="true" />
            </a>
            <span className="text-muted">Worldbuilder · in testing</span>
            <span className="text-muted">Tactical Simulator · soon</span>
          </nav>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6 text-[13px] text-muted">
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>© 2026 {COMPANY_NAME}</span>
            <a href="/terms" className="transition-colors hover:text-ink">
              Terms
            </a>
            <a href="/refunds" className="transition-colors hover:text-ink">
              Refund policy
            </a>
          </span>
          <span className="font-mono text-[12px]">{MAIN_DOMAIN}</span>
        </div>
      </div>
    </footer>
  );
}
