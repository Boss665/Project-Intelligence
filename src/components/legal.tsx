import type { ReactNode } from "react";

/** A policy page: title, last-updated date, then numbered sections. */
export function PolicyPage({ title, updated, intro, children }: { title: string; updated: string; intro: ReactNode; children: ReactNode }) {
  return (
    <article className="flex flex-col gap-8 text-[15px] leading-relaxed">
      <header className="flex flex-col gap-3 border-b border-line pb-6">
        <h1 className="font-display text-[32px] font-semibold leading-tight">{title}</h1>
        <p className="text-[13px] text-muted">Last updated {updated}</p>
        <div className="text-muted">{intro}</div>
      </header>
      {children}
    </article>
  );
}

export function PolicySection({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3" aria-labelledby={`s${n}`}>
      <h2 id={`s${n}`} className="font-display text-[19px] font-semibold">
        {n}. {title}
      </h2>
      <div className="flex flex-col gap-3 text-ink/90 [&_li]:ml-5 [&_li]:list-disc [&_ul]:flex [&_ul]:flex-col [&_ul]:gap-1.5">{children}</div>
    </section>
  );
}
