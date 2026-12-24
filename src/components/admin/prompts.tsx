"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import {
  Button,
  Card,
  CardTitle,
  ErrorNote,
  List,
  ListRow,
  LoadingRows,
  Page,
  PageHeader,
  Section,
  StatusNote,
  Tag,
} from "@/components/ui/core";
import { Field, Segmented, Select } from "@/components/ui/form";
import { LevelPicker } from "@/components/ui/level-picker";
import { clearPromptHistory, defaultPromptText, deletePromptVersion, keys, listPromptVersions, restorePromptVersion, savePromptVersion } from "@/lib/api";
import { SUBJECTS } from "@/lib/config";
import { buildSystemPrompt, PROMPT_VALUES, SYLLABUS_WORD_LIMIT } from "@/lib/prompts";
import type { Mode, PromptBlock, TierId } from "@/lib/types";

const BLOCKS = [
  { value: "shared", label: "Study · Shared rules" },
  { value: "teaching", label: "Study · Study help" },
  { value: "chat_shared", label: "Chat site · Rules" },
  { value: "general", label: "Chat site · Everyday chat" },
  { value: "world", label: "Worldbuilder" },
  { value: "level_primary", label: "Level · Primary" },
  { value: "level_secondary", label: "Level · Secondary" },
  { value: "level_jc", label: "Level · JC" },
  { value: "lite", label: "Lite" },
  { value: "standard", label: "Standard" },
  { value: "pro", label: "Pro" },
  { value: "primary_study", label: "Primary · Study" },
  { value: "primary_worksheets", label: "Primary · Worksheets" },
  { value: "primary_tutoring", label: "Primary · Tutoring" },
] as const;

const PRIMARY_NOTE = (mode: string) =>
  `Sent after the tier block when a Primary 1–6 student uses ${mode}. The app then adds the syllabus topics for their level and subject (from src/lib/syllabus-primary.ts).`;

const NOTES: Record<PromptBlock, string> = {
  shared: "Sent first in every Study mode (the Chat site has its own rules).",
  teaching: "Sent after the shared rules for study help on the Study home screen and in Study, Worksheets and Tutoring.",
  chat_shared: "Sent first on the Chat site, instead of Study's shared rules. Chat members and students both use it.",
  general: "Sent after the Chat site rules, instead of the study help block.",
  world: "The whole prompt for Worldbuilder, where the AI is called Lightspeed and always runs on Standard. The app then adds its own rules, the person's world and how to suggest pages. Study's rules, levels and tier blocks aren't sent there.",
  level_primary: "Sent after study help in every Study mode when the student is in Primary 1–6.",
  level_secondary: "Sent after study help in every Study mode when the student is in Secondary.",
  level_jc: "Sent after study help in every Study mode when the student is in JC.",
  lite: "Sent after the study help or everyday chat block when someone picks Lite.",
  standard: "Sent after the study help or everyday chat block when someone picks Standard.",
  pro: "Sent after the study help or everyday chat block when someone picks Pro.",
  primary_study: PRIMARY_NOTE("Study"),
  primary_worksheets: PRIMARY_NOTE("Worksheets"),
  primary_tutoring: PRIMARY_NOTE("Tutoring"),
};


export function PromptsScreen() {
  const { data: versions, error, isLoading } = useSWR(keys.promptVersions, listPromptVersions);
  const { mutate } = useSWRConfig();
  const [block, setBlock] = useState<PromptBlock>("shared");
  const [drafts, setDrafts] = useState<Partial<Record<PromptBlock, string>>>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  const current = versions?.find((v) => v.block === block && v.current);
  const history = versions?.filter((v) => v.block === block) ?? [];
  const saved = current?.text ?? "";
  const text = drafts[block] ?? saved;
  const dirty = text !== saved;
  const unsavedBlocks = BLOCKS.filter((b) => {
    const draft = drafts[b.value];
    const savedText = versions?.find((v) => v.block === b.value && v.current)?.text;
    return draft !== undefined && draft !== savedText;
  });

  const clearDraft = () =>
    setDrafts((d) => {
      const next = { ...d };
      delete next[block];
      return next;
    });

  async function save() {
    setBusy(true);
    try {
      await savePromptVersion(block, text);
      await mutate(keys.promptVersions);
      clearDraft();
      setNote("Saved. Students get this version from their next message.");
    } catch {
      setNote("Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function restore(id: string) {
    setBusy(true);
    try {
      await restorePromptVersion(id);
      await mutate(keys.promptVersions);
      clearDraft();
      setNote("Restored as a new version.");
    } catch {
      setNote("Couldn't restore. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function removeVersion(id: string) {
    setBusy(true);
    try {
      await deletePromptVersion(id);
      await mutate(keys.promptVersions);
      setNote("Removed that version.");
    } catch {
      setNote("Couldn't remove it. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function clearHistory() {
    const old = history.length - 1;
    if (!window.confirm(`Remove ${old} old version${old === 1 ? "" : "s"} of this prompt? The version in use stays. This can't be undone.`)) return;
    setBusy(true);
    try {
      const done = await clearPromptHistory(block);
      await mutate(keys.promptVersions);
      setNote(`Cleared ${done.removed} old version${done.removed === 1 ? "" : "s"}.`);
    } catch {
      setNote("Couldn't clear the history. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page wide>
      <PageHeader eyebrow="Admin" title="System prompts" description="Edit the instructions each AI tier follows. Changes apply from the next message." />

      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label="Prompt block"
          hideLabel
          options={BLOCKS}
          value={block}
          onChange={(b) => {
            setBlock(b);
            setNote("");
          }}
        />
        {unsavedBlocks.length > 0 && (
          <span className="text-[13px] text-warn-ink">Unsaved: {unsavedBlocks.map((b) => b.label).join(", ")}</span>
        )}
      </div>

      {error && <ErrorNote>Couldn&apos;t load prompts.</ErrorNote>}
      {isLoading && <LoadingRows count={2} />}
      {versions && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle description={NOTES[block]}>
              {`${BLOCKS.find((b) => b.value === block)?.label} block`}
            </CardTitle>
            <Tag tone={dirty ? "warn" : "info"}>{dirty ? "Unsaved changes" : "Saved"}</Tag>
          </div>
          <textarea
            aria-label="Prompt text"
            value={text}
            spellCheck={false}
            onChange={(e) => setDrafts((d) => ({ ...d, [block]: e.target.value }))}
            className="min-h-[440px] w-full resize-y rounded-[10px] border border-line-strong bg-canvas p-3.5 font-mono text-[13px] leading-relaxed hover:border-line-focus focus:border-line-focus"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[13px] text-muted">
              {text.length.toLocaleString()} characters
              {text.trim() === defaultPromptText(block).trim() ? " · matches the default" : ""}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <StatusNote>{note}</StatusNote>
              <Button variant="quiet" onClick={() => setDrafts((d) => ({ ...d, [block]: defaultPromptText(block) }))}>
                Reset to default
              </Button>
              <Button onClick={clearDraft} disabled={!dirty || busy}>
                Discard changes
              </Button>
              <Button variant="primary" onClick={save} disabled={!dirty || busy || !text.trim()}>
                {busy ? "Saving…" : "Save new version"}
              </Button>
            </div>
          </div>
        </Card>
      )}

      {versions && (
        <PromptPreview
          blocks={Object.fromEntries(
            BLOCKS.map((b) => [
              b.value,
              drafts[b.value] ?? versions.find((v) => v.block === b.value && v.current)?.text ?? "",
            ])
          )}
          hasDrafts={unsavedBlocks.length > 0}
        />
      )}

      <Section
        title="Version history"
        count={history.length}
        actions={
          history.length > 1 ? (
            <Button size="sm" onClick={() => void clearHistory()} disabled={busy}>
              <Trash2 size={15} aria-hidden="true" /> Clear old versions
            </Button>
          ) : undefined
        }
      >
        <List>
          {history.map((v) => (
            <ListRow key={v.id} title={`Saved ${v.savedOn}`} meta={`by ${v.savedBy} · ${v.text.length.toLocaleString()} characters`}>
              {v.current ? (
                <Tag>Current</Tag>
              ) : (
                <>
                  <Button onClick={() => restore(v.id)} disabled={busy}>
                    Restore
                  </Button>
                  <Button variant="quiet" aria-label={`Remove the version saved ${v.savedOn}`} title="Remove this version" onClick={() => void removeVersion(v.id)} disabled={busy}>
                    <Trash2 size={15} aria-hidden="true" />
                  </Button>
                </>
              )}
            </ListRow>
          ))}
        </List>
      </Section>
    </Page>
  );
}

const TIERS: ReadonlyArray<{ value: TierId; label: string }> = [
  { value: "lite", label: "Lite" },
  { value: "standard", label: "Standard" },
  { value: "pro", label: "Pro" },
];

const MODES: ReadonlyArray<{ value: Mode; label: string }> = [
  { value: "chat", label: "Study chat" },
  { value: "general", label: "Chat site" },
  { value: "world", label: "Worldbuilder" },
  { value: "study", label: "Study" },
  { value: "worksheets", label: "Worksheets" },
  { value: "tutoring", label: "Tutoring" },
];

/** Shows the full system prompt the AI gets, built the same way the server builds it. */
function PromptPreview({ blocks, hasDrafts }: { blocks: Partial<Record<PromptBlock, string>>; hasDrafts: boolean }) {
  const [tier, setTier] = useState<TierId>("standard");
  const [mode, setMode] = useState<Mode>("chat");
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [level, setLevel] = useState("O Levels");
  const text = buildSystemPrompt({ tier, mode, subject, level }, blocks);
  const words = text.split(/\s+/).filter(Boolean).length;

  return (
    <Card>
      <CardTitle
        description={
          <>
            The shared rules, then study help (or everyday chat), then the tier block, then (for Primary in Study,
            Worksheets or Tutoring) the primary block, then a short session line with the level&apos;s syllabus topics.
            In any block the app fills in{" "}
            {PROMPT_VALUES.map((v, i) => (
              <span key={v}>
                <code className="font-mono text-[13px] text-silver">{v}</code>
                {i < PROMPT_VALUES.length - 2 ? ", " : i === PROMPT_VALUES.length - 2 ? " and " : ""}
              </span>
            ))}
            . The student&apos;s saved syllabus is trimmed to {SYLLABUS_WORD_LIMIT.toLocaleString()} words.
            {hasDrafts && " This preview includes your unsaved changes."}
          </>
        }
      >
        What the AI receives
      </CardTitle>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
        <Segmented label="Tier" options={TIERS} value={tier} onChange={setTier} />
        <Segmented label="Mode" options={MODES} value={mode} onChange={setMode} />
        <Field label="Subject" className="w-[220px]">
          <Select options={SUBJECTS} value={subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
      </div>
      <LevelPicker all value={level} onChange={setLevel} />
      <pre
        aria-label="Assembled system prompt"
        tabIndex={0}
        className="max-h-[420px] overflow-auto rounded-[10px] border border-line bg-canvas p-3.5 font-mono text-[13px] leading-relaxed whitespace-pre-wrap text-silver"
      >
        {text}
      </pre>
      <p className="text-[13px] text-muted tabular-nums">
        {words.toLocaleString()} words · {text.length.toLocaleString()} characters
      </p>
    </Card>
  );
}
