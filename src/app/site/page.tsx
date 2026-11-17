import type { Metadata } from "next";
import {
  ArrowRight,
  ArrowUp,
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
import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand";
import { NightSky } from "@/components/night-sky";
import { ContourMap, HexRadar } from "@/components/site/product-art";
import { WarpField } from "@/components/site/warp-field";
import { buttonClass } from "@/components/ui/core";
import { cn } from "@/lib/cn";
import { APP_NAME, COMPANY_NAME, MAIN_DOMAIN, STUDY_URL } from "@/lib/config";

export const metadata: Metadata = {
  title: { absolute: `${COMPANY_NAME}: Study, Worldbuilder and Tactical Simulator` },
  description:
    "Nightfall builds focused AI tools. Nightfall Study is open now for students in Singapore, Primary 1 to JC 2. Worldbuilder and Tactical Simulator are coming soon.",
};

/*
  The main website, shown at the root of the main domain (see src/proxy.ts).
  Layout: a night-sky hero with the warp starfield, then one card per
  product: Study across the full width, the two coming products side by side.
*/

const PRODUCTS = [
  { name: "Study", status: "Live", host: `app.${MAIN_DOMAIN}`, colour: "var(--color-accent)", href: "#study" },
  { name: "Worldbuilder", status: "Coming soon", host: `worldbuilder.${MAIN_DOMAIN}`, colour: "var(--color-world)", href: "#worldbuilder" },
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
    title: "Free trial, then PayNow",
    text: "Every student starts with a free trial. After that, pay by PayNow with a reference code.",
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
      <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-10 px-5 pt-20 pb-28 sm:px-8 sm:pt-28 sm:pb-36">
        <div className="flex max-w-[780px] flex-col gap-6">
          <span className="eyebrow rise-in flex items-center gap-2.5 text-accent-ink">
            <span className="h-px w-8 bg-accent/70" aria-hidden="true" />
            {COMPANY_NAME}
          </span>
          <h1 className="rise-in font-display text-[clamp(40px,7.4vw,84px)] leading-[0.98] font-semibold text-balance [--i:1] [font-stretch:122%]">
            Learn, imagine and plan at <span className="text-accent">lightspeed</span>.
          </h1>
          <p className="rise-in max-w-[58ch] text-[17px] leading-relaxed text-ink/80 [--i:2] sm:text-[18.5px]">
            Nightfall makes focused AI tools that do one job well. Study is open now for students in Singapore, from Primary 1 to
            JC&nbsp;2. Worldbuilder and Tactical Simulator are on their way.
          </p>
          <div className="rise-in flex flex-wrap gap-3 pt-2 [--i:3]">
            <a href={STUDY_URL} className={cn(buttonClass("primary"), "min-h-12 px-5 text-[15.5px]")}>
              Open {APP_NAME}
              <ArrowRight size={18} aria-hidden="true" />
            </a>
            <a href="#products" className={cn(buttonClass("ghost"), "glass min-h-12 px-5 text-[15.5px]")}>
              See all products
            </a>
          </div>
        </div>

        {/* The product line-up, like a departures board. */}
        <ul className="rise-in grid gap-px overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.06] [--i:4] sm:grid-cols-3">
          {PRODUCTS.map((product) => (
            <li key={product.name} className="glass">
              <a href={product.href} className="group flex h-full flex-col gap-1.5 px-5 py-4 transition-colors hover:bg-white/[0.03]">
                <span className="flex items-center justify-between gap-3">
                  <span className="font-display text-[16px] font-semibold">{product.name}</span>
                  <StatusLight colour={product.colour} live={product.status === "Live"}>
                    {product.status}
                  </StatusLight>
                </span>
                <span className="truncate font-mono text-[12px] text-muted">{product.host}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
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
        <SectionHeading eyebrow="Products" title="Three tools, one night sky.">
          Each product has its own address under {MAIN_DOMAIN}. One is ready; two are being built.
        </SectionHeading>

        <StudyCard />

        <div className="grid gap-5 lg:grid-cols-2">
          <ComingSoonCard
            id="worldbuilder"
            name="Worldbuilder"
            host={`worldbuilder.${MAIN_DOMAIN}`}
            colour="var(--color-world)"
            art={<ContourMap />}
            summary="Build settings for stories and games with an AI that keeps track of your world: its maps, peoples, histories and rules."
            plans={["Maps with regions, routes and landmarks", "A canon the AI checks new ideas against", "Timelines, factions and family trees"]}
          />
          <ComingSoonCard
            id="tactical"
            name="Tactical Simulator"
            host={`tactical.${MAIN_DOMAIN}`}
            colour="var(--color-tactical)"
            art={<HexRadar />}
            summary="Set up a scenario on a hex map, play it turn by turn against an AI opponent, then replay every move to see what worked."
            plans={["Hex maps with terrain and line of sight", "An AI opponent that adapts to your plan", "Turn-by-turn replays and after-action notes"]}
          />
        </div>
      </div>
    </section>
  );
}

function SectionHeading({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  return (
    <div className="flex max-w-[640px] flex-col gap-3">
      <span className="eyebrow text-silver-dim">{eyebrow}</span>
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
                  Live
                </StatusLight>
              </span>
            </div>
            <p className="max-w-[52ch] text-[16.5px] leading-relaxed text-ink/85">
              An AI study partner for Singapore students, Primary 1 to JC 2. It knows the syllabus for each level, explains things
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
          <div className="flex flex-wrap gap-3 pt-1">
            <a href={STUDY_URL} className={cn(buttonClass("primary"), "min-h-12 px-5")}>
              Open {APP_NAME}
              <ArrowRight size={18} aria-hidden="true" />
            </a>
            <a href={`${STUDY_URL}/signup`} className={cn(buttonClass("ghost"), "min-h-12 px-5")}>
              Ask for an account
            </a>
          </div>
        </div>
        <StudyPreview />
      </div>
    </article>
  );
}

/** A still of the Study chat, built from the app's own pieces. */
function StudyPreview() {
  return (
    <figure className="flex flex-col gap-3 self-center" aria-label="A sample Study conversation">
      <div className="relative overflow-hidden rounded-2xl border border-line-strong/40 bg-canvas shadow-[0_30px_80px_-20px_oklch(0_0_0/0.7)]">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <span className="eyebrow truncate text-[10.5px] text-silver-dim">Primary 5 · Maths</span>
          <span className="shrink-0 rounded-full bg-hover px-2.5 py-0.5 text-[11px] whitespace-nowrap text-silver">Standard · Balanced</span>
        </div>
        <div className="flex flex-col gap-3 p-4 text-[13.5px] leading-snug">
          <div className="ml-auto max-w-[86%] rounded-2xl rounded-br-md border border-line-strong/40 bg-selected px-3.5 py-2.5">
            The ratio of boys to girls is 3 : 5. There are 24 more girls than boys. How many pupils are there?
          </div>
          <div className="flex items-start gap-2.5">
            <BrandMark className="mt-0.5 size-6" />
            <div className="surface flex flex-col gap-2 rounded-2xl rounded-tl-md border border-line px-3.5 py-3">
              <p>Let&apos;s use units.</p>
              <ol className="flex flex-col gap-1.5 tabular-nums">
                <li>
                  <span className="text-accent-ink">1.</span> Girls − boys = 5 − 3 = <strong>2 units</strong>
                </li>
                <li>
                  <span className="text-accent-ink">2.</span> 2 units = 24, so 1 unit = <strong>12</strong>
                </li>
                <li>
                  <span className="text-accent-ink">3.</span> Total = 8 units = 8 × 12 = <strong>96 pupils</strong>
                </li>
              </ol>
              <p className="text-muted">Want to try one like it on your own?</p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 border-t border-line p-2.5">
          <span className="flex-1 truncate px-2 text-[13px] text-muted">Reply…</span>
          <span className="flex size-8 items-center justify-center rounded-full bg-accent text-on-accent">
            <ArrowUp size={15} aria-hidden="true" />
          </span>
        </div>
      </div>
      <figcaption className="text-center text-[12.5px] text-muted">A sample conversation in Nightfall Study</figcaption>
    </figure>
  );
}

function ComingSoonCard({
  id,
  name,
  host,
  colour,
  art,
  summary,
  plans,
}: {
  id: string;
  name: string;
  host: string;
  colour: string;
  art: ReactNode;
  summary: string;
  plans: string[];
}) {
  return (
    <article id={id} className="surface group relative flex scroll-mt-24 flex-col overflow-hidden rounded-[24px] border border-line">
      <div className="relative h-[220px] border-b border-line bg-[oklch(0.13_0.024_275)] sm:h-[240px]">
        {art}
        <span
          className="eyebrow glass absolute top-4 left-4 rounded-full border px-3 py-1.5 text-[10.5px]"
          style={{ borderColor: `color-mix(in oklch, ${colour} 45%, transparent)`, color: colour }}
        >
          Coming soon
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
          <span className="eyebrow text-[10.5px] text-silver-dim">Planned</span>
          <ul className="flex flex-col gap-2">
            {plans.map((plan) => (
              <li key={plan} className="flex items-start gap-2.5 text-[14.5px] text-ink/85">
                <span aria-hidden="true" className="mt-[7px] size-1.5 shrink-0 rotate-45" style={{ background: colour }} />
                {plan}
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
        <SectionHeading eyebrow="For families" title="Made for how Singapore families study.">
          Nightfall Study covers Primary, Secondary and JC levels, and its Primary prompts follow the PSLE formats for English, Maths
          and Science.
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
          </div>
          <nav aria-label="Products" className="flex flex-col gap-2.5 text-[14px]">
            <span className="eyebrow text-[10.5px] text-silver-dim">Products</span>
            <a href={STUDY_URL} className="inline-flex items-center gap-1.5 text-ink/90 transition-colors hover:text-accent">
              {APP_NAME}
              <ArrowUpRight size={14} aria-hidden="true" />
            </a>
            <span className="text-muted">Worldbuilder · soon</span>
            <span className="text-muted">Tactical Simulator · soon</span>
          </nav>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6 text-[13px] text-muted">
          <span>
            © 2026 {COMPANY_NAME}
          </span>
          <span className="font-mono text-[12px]">{MAIN_DOMAIN}</span>
        </div>
      </div>
    </footer>
  );
}
