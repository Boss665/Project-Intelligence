"use client";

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
import { Segmented } from "@/components/ui/form";
import { defaultPromptText, keys, listPromptVersions, restorePromptVersion, savePromptVersion } from "@/lib/api";
import type { PromptBlock } from "@/lib/types";

const BLOCKS = [
  { value: "shared", label: "Shared rules" },
  { value: "lite", label: "Lite" },
  { value: "standard", label: "Standard" },
  { value: "pro", label: "Pro" },
] as const;

const NOTES: Record<PromptBlock, string> = {
  shared: "Sent first, before every tier block.",
  lite: "Sent after the shared rules when a student picks Lite.",
  standard: "Sent after the shared rules when a student picks Standard.",
  pro: "Sent after the shared rules when a student picks Pro.",
};

const VALUES = ["{{mode}}", "{{subject}}", "{{level}}", "{{syllabus_text}}"];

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

  return (
    <Page wide>
      <PageHeader title="System prompts" description="Edit the instructions each AI tier follows. Changes apply from the next message." />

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
              {block === "shared" ? "Shared rules" : `${BLOCKS.find((b) => b.value === block)?.label} block`}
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

      <Card>
        <CardTitle description="Keep these exactly as written. The app swaps in the real value for each conversation.">
          Values the app fills in
        </CardTitle>
        <ul className="flex flex-wrap gap-2">
          {VALUES.map((v) => (
            <li key={v} className="rounded-lg border border-line bg-canvas px-2.5 py-1.5 font-mono text-[13px]">
              {v}
            </li>
          ))}
        </ul>
      </Card>

      <Section title="Version history" count={history.length}>
        <List>
          {history.map((v) => (
            <ListRow key={v.id} title={`Saved ${v.savedOn}`} meta={`by ${v.savedBy} · ${v.text.length.toLocaleString()} characters`}>
              {v.current ? (
                <Tag>Current</Tag>
              ) : (
                <Button onClick={() => restore(v.id)} disabled={busy}>
                  Restore
                </Button>
              )}
            </ListRow>
          ))}
        </List>
      </Section>
    </Page>
  );
}
