"use client";
import * as React from "react";
import { Check, Copy } from "lucide-react";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import css from "highlight.js/lib/languages/css";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import markdown from "highlight.js/lib/languages/markdown";
import python from "highlight.js/lib/languages/python";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";

import { copyText } from "@/lib/copy-text";
import { cn } from "@/lib/utils";
import { CONTROL_H_SM, FOCUS_RING } from "@/lib/ui/tokens";

/*
 * Fenced code in an answer. A deliberately small grammar set — the ten
 * languages a pilot workspace actually pastes — registered once at module
 * load, not the full highlight.js bundle. Unknown languages render as plain
 * monospace; nothing is guessed. Colours live in portal.css under
 * `.portal-code` and read the theme tokens.
 */

const GRAMMARS = { bash, css, javascript, json, markdown, python, sql, typescript, xml, yaml } as const;
for (const [name, grammar] of Object.entries(GRAMMARS)) hljs.registerLanguage(name, grammar);

const ALIASES: Record<string, keyof typeof GRAMMARS> = {
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  ts: "typescript",
  tsx: "typescript",
  py: "python",
  md: "markdown",
  yml: "yaml",
  html: "xml",
  htm: "xml",
  svg: "xml",
  postgres: "sql",
  postgresql: "sql",
  jsonc: "json",
};

export function resolveGrammar(language: string | undefined): keyof typeof GRAMMARS | null {
  if (!language) return null;
  const key = language.trim().toLowerCase();
  if (key in GRAMMARS) return key as keyof typeof GRAMMARS;
  return ALIASES[key] ?? null;
}

export function CodeBlock({ code, language }: { code: string; language?: string }) {
  const [copied, setCopied] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const grammar = resolveGrammar(language);
  const html = React.useMemo(() => {
    if (!grammar) return null;
    try {
      return hljs.highlight(code, { language: grammar, ignoreIllegals: true }).value;
    } catch {
      return null;
    }
  }, [code, grammar]);

  async function copy() {
    const ok = await copyText(code);
    setFailed(!ok);
    setCopied(ok);
    if (ok) window.setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="portal-code my-4 max-w-full overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between gap-2 px-3 py-1">
        <span className="truncate font-mono text-xs font-medium lowercase text-muted-foreground">{language ?? "code"}</span>
        <button type="button" onClick={() => void copy()} aria-label={copied ? "Copied" : "Copy code"} className={cn("inline-flex shrink-0 items-center gap-1 rounded-lg px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:px-2", CONTROL_H_SM, FOCUS_RING)}>
          {copied ? <Check className="size-3 text-primary" aria-hidden /> : <Copy className="size-3" aria-hidden />}
          {copied ? "Copied" : failed ? "Copy failed — select the text" : "Copy"}
        </button>
      </div>
      {/* tabIndex: a scroll box only a wheel can move fails WCAG 2.1.1. */}
      <pre tabIndex={0} role="region" aria-label={language ? `${language} code block` : "Code block"} className={cn("max-h-[30rem] overflow-auto bg-muted/40 p-3 text-[13px] leading-relaxed", "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring")}>
        {html === null ? <code className="block whitespace-pre font-mono text-foreground">{code}</code> : <code className="block whitespace-pre font-mono text-foreground" dangerouslySetInnerHTML={{ __html: html }} />}
      </pre>
    </div>
  );
}
