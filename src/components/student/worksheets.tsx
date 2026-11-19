"use client";

import { Download, FileText, FileType, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import {
  Button,
  Card,
  CardTitle,
  EmptyState,
  ErrorNote,
  List,
  ListRow,
  LoadingRows,
  Page,
  PageHeader,
  Section,
  Tag,
} from "@/components/ui/core";
import { Field, Input, Segmented, Select, SwitchRow } from "@/components/ui/form";
import { LevelPicker } from "@/components/ui/level-picker";
import { Markdown } from "@/components/ui/markdown";
import { createWorksheet, deleteWorksheet, getMe, keys, listWorksheets, worksheetFileUrl } from "@/lib/api";
import { LEVELS, SUBJECTS, levelOpen } from "@/lib/config";
import type { QuestionMix, Worksheet, WorksheetQuestion } from "@/lib/types";
import { MIX_OPTIONS, totalMarks, TYPE_LABEL } from "@/lib/worksheet";

const COUNTS = [
  { value: "5", label: "5" },
  { value: "10", label: "10" },
  { value: "20", label: "20" },
] as const;

const LETTERS = "abcdefgh";

export function WorksheetsScreen() {
  const { data: sheets, error, isLoading } = useSWR(keys.worksheets, listWorksheets);
  const { mutate } = useSWRConfig();
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const { data: me } = useSWR(keys.me, getMe);
  const [pickedLevel, setLevel] = useState<string | null>(null);
  const admin = me?.role === "admin";
  // The student's own level, unless it isn't open yet (the test launch): then the first open one.
  const ownLevel = me?.level && (admin || levelOpen(me.level)) ? me.level : (LEVELS.find(levelOpen) ?? LEVELS[0]);
  const level = pickedLevel ?? ownLevel;
  const [topic, setTopic] = useState("");
  const [count, setCount] = useState<(typeof COUNTS)[number]["value"]>("10");
  const [mix, setMix] = useState<QuestionMix>("mixed");
  const [answerKey, setAnswerKey] = useState(true);
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  async function generate() {
    setCreating(true);
    try {
      const sheet = await createWorksheet({ subject, level, topic, count: Number(count), answerKey, mix });
      await mutate(keys.worksheets);
      setTopic("");
      setOpenId(sheet.id);
    } catch {
      /* the message is shown by ErrorToast */
    } finally {
      setCreating(false);
    }
  }

  async function remove(id: string) {
    await deleteWorksheet(id);
    mutate(keys.worksheets);
  }

  return (
    <Page>
      <PageHeader eyebrow="Study tools" title="Worksheets" description="Make a practice sheet for any subject and level, then download it as a PDF or Word file to print." />

      <Card>
        <CardTitle>New worksheet</CardTitle>
        <LevelPicker all={admin} value={level} onChange={setLevel} />
        <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
          <Field label="Subject">
            <Select options={SUBJECTS} value={subject} onChange={(e) => setSubject(e.target.value)} />
          </Field>
          <Field label="Topic">
            <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Fractions" />
          </Field>
        </div>
        <div className="flex flex-wrap items-end gap-6">
          <Segmented label="Questions" options={COUNTS} value={count} onChange={setCount} />
          <Segmented label="Kinds of question" options={MIX_OPTIONS} value={mix} onChange={setMix} />
          <div className="min-w-[220px] flex-1">
            <SwitchRow title="Include answer key" checked={answerKey} onChange={setAnswerKey} />
          </div>
        </div>
        <div className="flex justify-end">
          <Button variant="primary" onClick={generate} disabled={creating || !topic.trim()}>
            {creating ? "Generating…" : "Generate worksheet"}
          </Button>
        </div>
      </Card>

      <Section title="Recent worksheets" count={sheets?.length}>
        {error && <ErrorNote>Couldn&apos;t load your worksheets.</ErrorNote>}
        {isLoading && <LoadingRows />}
        {sheets && sheets.length === 0 && <EmptyState>No worksheets yet.</EmptyState>}
        {sheets && sheets.length > 0 && (
          <List>
            {sheets.map((sheet) => {
              const marks = totalMarks(sheet.questions);
              return (
                <ListRow
                  key={sheet.id}
                  title={sheet.title}
                  meta={`${sheet.subject} · ${sheet.level} · ${sheet.questions.length} questions${marks ? ` · ${marks} marks` : ""}`}
                  below={openId === sheet.id ? <SheetPreview sheet={sheet} /> : undefined}
                >
                  <DownloadMenu sheet={sheet} />
                  <Button aria-expanded={openId === sheet.id} onClick={() => setOpenId(openId === sheet.id ? null : sheet.id)}>
                    {openId === sheet.id ? "Close" : "Open"}
                  </Button>
                  <Button variant="quiet" aria-label={`Delete ${sheet.title}`} onClick={() => remove(sheet.id)}>
                    <Trash2 size={16} aria-hidden="true" />
                  </Button>
                </ListRow>
              );
            })}
          </List>
        )}
      </Section>
    </Page>
  );
}

function SheetPreview({ sheet }: { sheet: Worksheet }) {
  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col gap-4">
        {sheet.questions.map((q, i) => (
          <QuestionView key={i} q={q} n={i + 1} />
        ))}
      </ol>
      {sheet.answers && sheet.answers.length > 0 && (
        <details className="rounded-[10px] border border-line bg-canvas px-3.5 py-2.5">
          <summary className="cursor-pointer text-muted">Answer key</summary>
          <ol className="mt-3 flex flex-col gap-3">
            {sheet.answers.map((a, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="w-6 shrink-0 font-semibold tabular-nums">{i + 1}.</span>
                <Markdown>{a}</Markdown>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}

function QuestionView({ q, n }: { q: WorksheetQuestion; n: number }) {
  return (
    <li className="flex gap-2.5">
      <span className="w-6 shrink-0 pt-px font-semibold tabular-nums">{n}.</span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <Markdown>{q.text}</Markdown>
          <span className="flex shrink-0 items-center gap-1.5">
            <Tag>{TYPE_LABEL[q.type]}</Tag>
            {q.marks > 0 && <span className="text-[13px] text-muted tabular-nums">[{q.marks}]</span>}
          </span>
        </div>
        {q.options && (
          <ol className="flex flex-col gap-1">
            {q.options.map((o, i) => (
              <li key={i} className="flex gap-2">
                <span className="w-7 shrink-0 text-muted tabular-nums">({i + 1})</span>
                <Markdown>{o}</Markdown>
              </li>
            ))}
          </ol>
        )}
        {q.parts && (
          <ol className="flex flex-col gap-1">
            {q.parts.map((p, i) => (
              <li key={i} className="flex gap-2">
                <span className="w-7 shrink-0 text-muted">({LETTERS[i]})</span>
                <Markdown>{p}</Markdown>
              </li>
            ))}
          </ol>
        )}
      </div>
    </li>
  );
}

/** Download as PDF or Word, with or without the answer key. */
function DownloadMenu({ sheet }: { sheet: Worksheet }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const hasKey = Boolean(sheet.answers?.length);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const items: Array<{ format: "pdf" | "docx"; withKey: boolean; label: string; hint: string }> = [
    { format: "pdf", withKey: false, label: "PDF", hint: "Ready to print" },
    { format: "docx", withKey: false, label: "Word", hint: "Edit before printing" },
    ...(hasKey
      ? [
          { format: "pdf" as const, withKey: true, label: "PDF with answer key", hint: "Answers on the last page" },
          { format: "docx" as const, withKey: true, label: "Word with answer key", hint: "Answers on the last page" },
        ]
      : []),
  ];

  return (
    <div ref={wrapRef} className="relative">
      <Button aria-haspopup="menu" aria-expanded={open} aria-controls={menuId} onClick={() => setOpen((o) => !o)}>
        <Download size={16} aria-hidden="true" />
        Download
      </Button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="Download worksheet"
          className="absolute right-0 z-20 mt-1.5 flex min-w-[240px] flex-col gap-0.5 rounded-[14px] border border-line-strong/50 bg-raised p-1.5 shadow-[0_12px_32px_oklch(0_0_0/0.5)]"
        >
          {items.map((item) => {
            const Icon = item.format === "pdf" ? FileText : FileType;
            return (
              <a
                key={`${item.format}-${item.withKey}`}
                role="menuitem"
                href={worksheetFileUrl(sheet.id, item.format, item.withKey)}
                download
                onClick={() => setOpen(false)}
                className="flex min-h-12 items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 hover:bg-hover"
              >
                <Icon size={16} className="shrink-0 text-muted" aria-hidden="true" />
                <span className="flex flex-col">
                  <span className="text-sm font-medium">{item.label}</span>
                  <span className="text-xs text-muted">{item.hint}</span>
                </span>
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}
