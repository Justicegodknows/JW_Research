"use client";
import * as React from "react";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowUpRight } from "lucide-react";

import { dropBracketedUrls, normalizeCitations } from "@/lib/markdown-text";
import { cn } from "@/lib/utils";

import { Citation, type Source } from "./citation";
import { CodeBlock } from "./code-block";

/*
 * Assistant text as Markdown, ported from vlincta-AI's chat
 * (`src/components/portal/chat/markdown.tsx`): GFM (tables, task lists,
 * strikethrough), headings with deterministic ids, links that open in a new
 * tab with `rel="noopener noreferrer"`, inline code, and fenced blocks through
 * <CodeBlock>. No raw HTML is rendered — react-markdown escapes it.
 *
 * JW_Research adds citations: a `[n]` that matches a retrieved source becomes
 * a link to `#jw-cite-n` before parsing, and the anchor renderer draws it as a
 * <Citation> pill. Vlincta's file cards and image lightbox are not ported.
 */

function isExternal(href: string | undefined): boolean {
  return typeof href === "string" && /^(https?:)?\/\//i.test(href);
}

function flattenText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(flattenText).join("");
  if (React.isValidElement<{ children?: ReactNode }>(node)) return flattenText(node.props.children);
  return "";
}

export function slugify(text: string): string {
  const slug = text
    .toLowerCase()
    .trim()
    .replace(/[^\p{Letter}\p{Number}\s-]/gu, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return slug.length > 0 ? slug : "section";
}

function Heading({ level, className, children, ...props }: ComponentPropsWithoutRef<"h1"> & { level: 1 | 2 | 3 | 4 }) {
  const Tag = `h${level}` as const;
  const sizes = {
    1: "mb-2 mt-6 text-xl font-semibold first:mt-0",
    2: "mb-2 mt-5 text-lg font-semibold first:mt-0",
    3: "mb-1 mt-4 text-base font-semibold first:mt-0",
    4: "mb-1 mt-4 text-[15px] font-semibold first:mt-0",
  } as const;
  return (
    <Tag id={slugify(flattenText(children))} className={cn(sizes[level], className)} {...props}>
      {children}
    </Tag>
  );
}

function Code({ className, children }: ComponentPropsWithoutRef<"code">) {
  const text = typeof children === "string" ? children : Array.isArray(children) ? children.join("") : String(children ?? "");
  const match = /language-([\w+-]+)/.exec(className ?? "");
  const isBlock = Boolean(match) || text.includes("\n");
  if (!isBlock) return <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-foreground">{children}</code>;
  return <CodeBlock language={match?.[1]} code={text.replace(/\n$/, "")} />;
}

const CITE_PREFIX = "#jw-cite-";
const SourcesContext = React.createContext<Map<number, Source>>(new Map());

/** `[n]` → `[n](#jw-cite-n)` for each n that names a source; links stay links. */
export function linkCitations(text: string, sources: Map<number, Source>): string {
  text = normalizeCitations(dropBracketedUrls(text));
  if (sources.size === 0) return text;
  return text.replace(/\[(\d+)\](?![(\[])/g, (whole, n: string) =>
    sources.has(Number(n)) ? `[${n}](${CITE_PREFIX}${n})` : whole,
  );
}

function Anchor({ href, children, ...props }: ComponentPropsWithoutRef<"a">) {
  const sources = React.useContext(SourcesContext);
  if (typeof href === "string" && href.startsWith(CITE_PREFIX)) {
    const source = sources.get(Number(href.slice(CITE_PREFIX.length)));
    if (source) return <Citation source={source} />;
  }
  const external = isExternal(href);
  return (
    <a href={href} className="font-medium text-primary underline underline-offset-2 hover:opacity-80" target={external ? "_blank" : undefined} rel={external ? "noopener noreferrer" : undefined} {...props}>
      {children}
      {external ? <ArrowUpRight className="ml-0.5 inline-block size-3 align-[-0.1em]" aria-hidden /> : null}
    </a>
  );
}

/** react-markdown passes the hast `node` to every renderer; it must not reach the DOM. */
function dom<T extends { node?: unknown }>(props: T): Omit<T, "node"> {
  const { node, ...rest } = props;
  void node;
  return rest;
}

const components: Components = {
  p: (props) => <p className="my-3 first:mt-0 last:mb-0" {...dom(props)} />,
  a: (props) => <Anchor {...dom(props)} />,
  img: () => null,
  ul: (props) => <ul className="my-3 list-disc space-y-1 pl-5" {...dom(props)} />,
  ol: (props) => <ol className="my-3 list-decimal space-y-1 pl-5" {...dom(props)} />,
  li: (props) => <li className="leading-relaxed" {...dom(props)} />,
  h1: (props) => <Heading level={1} {...dom(props)} />,
  h2: (props) => <Heading level={2} {...dom(props)} />,
  h3: (props) => <Heading level={3} {...dom(props)} />,
  h4: (props) => <Heading level={4} {...dom(props)} />,
  h5: (props) => <Heading level={4} {...dom(props)} />,
  h6: (props) => <Heading level={4} {...dom(props)} />,
  blockquote: (props) => <blockquote className="my-3 border-l-2 border-border pl-3 text-muted-foreground" {...dom(props)} />,
  hr: () => <hr className="my-4 border-border" />,
  strong: (props) => <strong className="font-semibold" {...dom(props)} />,
  em: (props) => <em className="italic" {...dom(props)} />,
  del: (props) => <del className="text-muted-foreground line-through" {...dom(props)} />,
  input: (props) => <input className="mr-2 align-middle accent-primary" {...dom(props)} disabled aria-label="Task item" />,
  table: (props) => (
    <div tabIndex={0} role="region" aria-label="Table" className="my-4 max-w-full overflow-x-auto rounded-xl border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
      <table className="w-max min-w-full border-collapse text-sm" {...dom(props)} />
    </div>
  ),
  th: (props) => <th className="border-b border-border px-3 py-2 text-left text-meta font-semibold text-muted-foreground" {...dom(props)} />,
  td: (props) => <td className="border-b border-border px-3 py-2 align-top" {...dom(props)} />,
  pre: ({ children }) => <>{children}</>,
  code: Code,
};

function MarkdownBase({ children, sources }: { children: string; sources?: Source[] }) {
  const byNumber = React.useMemo(
    () => new Map((sources ?? []).filter((s) => s.n && s.url).map((s) => [s.n, s] as const)),
    [sources],
  );
  return (
    <SourcesContext.Provider value={byNumber}>
      <div className="min-w-0 max-w-full text-[15px] leading-relaxed text-foreground [word-break:break-word]">
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
          {linkCitations(children, byNumber)}
        </ReactMarkdown>
      </div>
    </SourcesContext.Provider>
  );
}

export const Markdown = React.memo(MarkdownBase);
