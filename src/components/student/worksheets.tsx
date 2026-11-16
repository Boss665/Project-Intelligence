"use client";

import { Download } from "lucide-react";
import { useState } from "react";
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
} from "@/components/ui/core";
import { Field, Input, Segmented, Select, SwitchRow } from "@/components/ui/form";
import { LevelPicker } from "@/components/ui/level-picker";
import { createWorksheet, getMe, keys, listWorksheets } from "@/lib/api";
import { SUBJECTS } from "@/lib/config";
import type { Worksheet } from "@/lib/types";

const COUNTS = [
  { value: "5", label: "5" },
  { value: "10", label: "10" },
  { value: "20", label: "20" },
] as const;

function download(sheet: Worksheet) {
  const lines = [
    sheet.title,
    `${sheet.subject} · ${sheet.level}`,
    "",
    ...sheet.questions.map((q, i) => `${i + 1}. ${q}`),
    ...(sheet.answers?.length ? ["", "Answer key", ...sheet.answers.map((a, i) => `${i + 1}. ${a}`)] : []),
  ];
  const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${sheet.title}.txt`;
  link.click();
  URL.revokeObjectURL(url);
}

export function WorksheetsScreen() {
  const { data: sheets, error, isLoading } = useSWR(keys.worksheets, listWorksheets);
  const { mutate } = useSWRConfig();
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const { data: me } = useSWR(keys.me, getMe);
  const [pickedLevel, setLevel] = useState<string | null>(null);
  const level = pickedLevel ?? me?.level ?? "Secondary 1";
  const [topic, setTopic] = useState("");
  const [count, setCount] = useState<(typeof COUNTS)[number]["value"]>("10");
  const [answerKey, setAnswerKey] = useState(true);
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  async function generate() {
    setCreating(true);
    try {
      const sheet = await createWorksheet({ subject, level, topic, count: Number(count), answerKey });
      await mutate(keys.worksheets);
      setTopic("");
      setOpenId(sheet.id);
    } catch {
      /* the message is shown by ErrorToast */
    } finally {
      setCreating(false);
    }
  }

  return (
    <Page>
      <PageHeader title="Worksheets" description="Make a practice sheet for any subject and level." />

      <Card>
        <CardTitle>New worksheet</CardTitle>
        <LevelPicker value={level} onChange={setLevel} />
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
            {sheets.map((sheet) => (
              <ListRow
                key={sheet.id}
                title={sheet.title}
                meta={`${sheet.subject} · ${sheet.level} · ${sheet.questions.length} questions`}
                below={
                  openId === sheet.id ? (
                    <div className="flex flex-col gap-4">
                      <ol className="flex list-decimal flex-col gap-2 pl-6">
                        {sheet.questions.map((q, i) => (
                          <li key={i}>{q}</li>
                        ))}
                      </ol>
                      {sheet.answers && sheet.answers.length > 0 && (
                        <details>
                          <summary className="cursor-pointer text-muted">Answer key</summary>
                          <ol className="mt-2 flex list-decimal flex-col gap-2 pl-6">
                            {sheet.answers.map((a, i) => (
                              <li key={i}>{a}</li>
                            ))}
                          </ol>
                        </details>
                      )}
                    </div>
                  ) : undefined
                }
              >
                <Button onClick={() => download(sheet)}>
                  <Download size={16} aria-hidden="true" />
                  Download
                </Button>
                <Button aria-expanded={openId === sheet.id} onClick={() => setOpenId(openId === sheet.id ? null : sheet.id)}>
                  {openId === sheet.id ? "Close" : "Open"}
                </Button>
              </ListRow>
            ))}
          </List>
        )}
      </Section>
    </Page>
  );
}
