"use client";

import { FileText, Upload } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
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
  StatusNote,
} from "@/components/ui/core";
import { Field, Select } from "@/components/ui/form";
import { addSyllabusDoc, keys, listSyllabus, removeSyllabusDoc } from "@/lib/api";
import { LEVELS, MAX_SYLLABUS_DOCS, MAX_UPLOAD_MB, SUBJECTS, SYLLABUS_FILE_TYPES } from "@/lib/config";
import { cn } from "@/lib/cn";

const MAX_MB = MAX_UPLOAD_MB;

export function SyllabusScreen() {
  const { data: docs, error, isLoading } = useSWR(keys.syllabus, listSyllabus);
  const { mutate } = useSWRConfig();
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [level, setLevel] = useState(LEVELS[0]);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<{ text: string; bad?: boolean }>({ text: "" });
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const full = (docs?.length ?? 0) >= MAX_SYLLABUS_DOCS;

  async function upload(file: File | undefined) {
    if (!file) return;
    if (full) return setStatus({ text: `You can save up to ${MAX_SYLLABUS_DOCS} documents.`, bad: true });
    if (file.size > MAX_MB * 1024 * 1024) return setStatus({ text: `Files must be ${MAX_MB} MB or smaller.`, bad: true });
    setUploading(true);
    setStatus({ text: "" });
    try {
      await addSyllabusDoc({ file, subject, level });
      await mutate(keys.syllabus);
      setStatus({ text: `Saved ${file.name}` });
    } catch (e) {
      setStatus({ text: e instanceof Error ? e.message : "Couldn't save that file.", bad: true });
    } finally {
      setUploading(false);
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  async function remove(id: string) {
    await removeSyllabusDoc(id);
    setConfirmId(null);
    mutate(keys.syllabus);
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    upload(event.dataTransfer.files?.[0]);
  }

  return (
    <Page>
      <PageHeader
        title="Syllabus"
        description="Save your syllabus documents so your study help follows what you're taught."
      />

      <Card>
        <CardTitle>Add a document</CardTitle>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4">
          <Field label="Subject">
            <Select options={SUBJECTS} value={subject} onChange={(e) => setSubject(e.target.value)} />
          </Field>
          <Field label="Level">
            <Select options={LEVELS} value={level} onChange={(e) => setLevel(e.target.value)} />
          </Field>
        </div>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cn(
            "flex flex-col items-center gap-3 rounded-xl border border-dashed bg-canvas px-4 py-7 text-center transition-colors",
            dragging ? "border-accent" : "border-line-focus"
          )}
        >
          <Upload size={24} className="text-muted" aria-hidden="true" />
          <span>Drop your syllabus file here, or choose one</span>
          <span className="text-[13px] text-muted">PDF, Word or text, up to {MAX_MB} MB each</span>
          <Button variant="primary" onClick={() => fileRef.current?.click()} disabled={uploading || full}>
            {uploading ? "Uploading…" : "Choose a file"}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept={SYLLABUS_FILE_TYPES}
            className="hidden"
            tabIndex={-1}
            onChange={(e) => upload(e.target.files?.[0])}
          />
          <StatusNote tone={status.bad ? "bad" : "good"}>{status.text}</StatusNote>
        </div>
      </Card>

      <Section title="Saved documents" count={docs?.length}>
        {error && <ErrorNote>Couldn&apos;t load your documents.</ErrorNote>}
        {isLoading && <LoadingRows />}
        {docs && docs.length === 0 && <EmptyState>No documents saved yet.</EmptyState>}
        {docs && docs.length > 0 && (
          <List>
            {docs.map((doc) => (
              <ListRow
                key={doc.id}
                leading={<FileText size={20} />}
                title={doc.name}
                meta={`${doc.subject} · ${doc.level} · ${doc.sizeLabel} · Added ${doc.addedOn}`}
              >
                {doc.url && (
                  <a href={doc.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center rounded-[10px] border border-line-strong px-4 hover:bg-hover">
                    Open
                  </a>
                )}
                {confirmId === doc.id ? (
                  <>
                    <Button variant="danger" onClick={() => remove(doc.id)}>
                      Confirm remove
                    </Button>
                    <Button variant="quiet" onClick={() => setConfirmId(null)}>
                      Cancel
                    </Button>
                  </>
                ) : (
                  <Button onClick={() => setConfirmId(doc.id)}>Remove</Button>
                )}
              </ListRow>
            ))}
          </List>
        )}
        {docs && (
          <p className="text-[13px] text-muted">
            {docs.length} of {MAX_SYLLABUS_DOCS} documents saved
          </p>
        )}
      </Section>
    </Page>
  );
}
