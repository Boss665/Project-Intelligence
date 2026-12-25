"use client";

import { useMemo, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Shows the AI's replies with their formatting: **bold**, *italics*, lists,
 * headings, tables and code. Images and raw HTML in a reply aren't rendered, and links
 * open in a new tab.
 */
const components: Components = {
  p: ({ children }) => <p className="my-2 first:mt-0 last:mb-0">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  // data-heading marks # to ### for the wiki's contents list.
  h1: ({ children }) => <h3 data-heading className="mt-4 mb-2 font-display text-lg font-semibold first:mt-0">{children}</h3>,
  h2: ({ children }) => <h3 data-heading className="mt-4 mb-2 font-display text-lg font-semibold first:mt-0">{children}</h3>,
  h3: ({ children }) => <h4 data-heading className="mt-3 mb-1.5 font-display text-base font-semibold first:mt-0">{children}</h4>,
  h4: ({ children }) => <h4 className="mt-3 mb-1.5 font-semibold first:mt-0">{children}</h4>,
  ul: ({ children }) => <ul className="my-2 flex list-disc flex-col gap-1 pl-5 marker:text-silver-dim">{children}</ul>,
  ol: ({ children }) => <ol className="my-2 flex list-decimal flex-col gap-1 pl-5 marker:text-silver-dim">{children}</ol>,
  li: ({ children }) => <li className="pl-0.5">{children}</li>,
  blockquote: ({ children }) => <blockquote className="my-2 border-l-2 border-line-strong pl-3 text-muted">{children}</blockquote>,
  hr: () => <hr className="my-4 border-line" />,
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-ink underline underline-offset-4">
      {children}
    </a>
  ),
  // Never loaded: a reply tricked into naming an image could send the chat's text to its address.
  img: ({ alt }) => <>{alt}</>,
  code: ({ children, className }) =>
    className ? (
      <code className={className}>{children}</code>
    ) : (
      <code className="rounded bg-hover px-1 py-0.5 font-mono text-[0.92em]">{children}</code>
    ),
  pre: ({ children }) => (
    <pre className="my-2 overflow-x-auto rounded-[10px] border border-line bg-canvas p-3 font-mono text-[13px] leading-relaxed">{children}</pre>
  ),
  table: ({ children }) => (
    <div className="my-2 overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="border-b border-line-strong px-2.5 py-1.5 font-semibold">{children}</th>,
  td: ({ children }) => <td className="border-b border-line px-2.5 py-1.5 align-top">{children}</td>,
};

/** `link` draws some links itself (the wiki's own pages); return null to leave one as an ordinary link. */
export function Markdown({ children, link }: { children: string; link?: (href: string, children: ReactNode) => ReactNode }) {
  const used = useMemo<Components>(() => {
    const Plain = components.a as (props: { children?: ReactNode; href?: string }) => ReactNode;
    if (!link) return components;
    return { ...components, a: ({ children, href }) => link(href ?? "", children) ?? Plain({ children, href }) };
  }, [link]);
  return (
    <div className="min-w-0 break-words">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={used}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
