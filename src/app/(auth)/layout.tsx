import { Fragment, type CSSProperties } from "react";
import { ArrowUpRight, BookOpen, FileText, GraduationCap, MessagesSquare } from "lucide-react";
import { Brand } from "@/components/brand";
import { NightSky } from "@/components/night-sky";
import { ShootingStars } from "@/components/shooting-stars";
import { COMPANY_NAME, MAIN_SITE_URL } from "@/lib/config";

const FEATURES = [
  { icon: MessagesSquare, text: "Chat with an AI that follows the Singapore syllabus, Primary 1 to JC 2" },
  { icon: BookOpen, text: "Turn your notes into flashcards and quizzes" },
  { icon: FileText, text: "Make practice worksheets to print, with an answer key" },
  { icon: GraduationCap, text: "Work through hard questions one step at a time" },
];

const HEADLINE = ["Your", "study", "desk,", "after", "dark."];

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      {/* The night-sky panel: the brand and what the app does. Wide screens only. */}
      <aside className="relative hidden overflow-hidden border-r border-line lg:flex">
        <NightSky stars={120} seed={11} horizon={0.8} />
        <ShootingStars className="[mask-image:linear-gradient(to_bottom,black_50%,transparent_75%)]" />
        <div className="relative flex w-full flex-col justify-between gap-10 p-10 xl:p-14">
          <Brand />
          <div className="flex max-w-[480px] flex-col gap-7">
            <h2 className="font-display text-[clamp(32px,3.2vw,44px)] leading-[1.05] font-semibold text-balance">
              {HEADLINE.map((word, i) => (
                <Fragment key={word}>
                  <span className="word-mask">
                    <span className="word-rise" style={{ "--w": i } as CSSProperties}>
                      {word}
                    </span>
                  </span>{" "}
                </Fragment>
              ))}
            </h2>
            <ul className="flex flex-col gap-3.5">
              {FEATURES.map(({ icon: Icon, text }, i) => (
                <li key={text} className="rise-in group flex items-start gap-3 text-[15.5px] text-ink/85" style={{ "--i": i + 5 } as CSSProperties}>
                  <span className="glass mt-px flex size-8 shrink-0 items-center justify-center rounded-lg ring-1 ring-white/10 transition-transform duration-300 ease-out group-hover:-rotate-6 group-hover:scale-110">
                    <Icon size={16} className="text-accent" aria-hidden="true" />
                  </span>
                  <span className="pt-1">{text}</span>
                </li>
              ))}
            </ul>
          </div>
          <a
            href={MAIN_SITE_URL}
            className="inline-flex w-fit items-center gap-1.5 text-[13px] text-muted transition-colors hover:text-ink"
          >
            A {COMPANY_NAME} product
            <ArrowUpRight size={14} aria-hidden="true" />
          </a>
        </div>
      </aside>

      <main className="relative flex flex-col items-center justify-center gap-7 px-5 py-10">
        <div aria-hidden="true" className="starfield pointer-events-none absolute inset-x-0 top-0 h-64 opacity-70 lg:hidden" />
        <ShootingStars className="bottom-auto h-64 lg:hidden" minGap={6000} maxGap={11000} />
        <div className="relative lg:hidden">
          <Brand />
        </div>
        <div className="rise-in relative w-full max-w-[420px]">{children}</div>
        <a href={MAIN_SITE_URL} className="relative text-[13px] text-muted transition-colors hover:text-ink lg:hidden">
          A {COMPANY_NAME} product
        </a>
      </main>
    </div>
  );
}
