"use client";

import { useState, type FormEvent } from "react";
import { Button, StatusNote } from "@/components/ui/core";
import { Field, Input, Select } from "@/components/ui/form";
import { LevelPicker } from "@/components/ui/level-picker";
import { Dialog } from "@/components/ui/overlay";
import { addStudentSyllabus } from "@/lib/api";
import { MAX_UPLOAD_MB, SUBJECTS, UPLOAD_FILE_TYPES } from "@/lib/config";
import type { Student } from "@/lib/types";

/** Adds a syllabus document a student emailed in to their account. */
export function AddSyllabusDialog({ student, onClose }: { student: Student | null; onClose: () => void }) {
  return (
    <Dialog open={student !== null} onClose={onClose} title={`Add a syllabus file${student ? ` for ${student.name}` : ""}`}>
      {student && <AddSyllabusForm key={student.id} student={student} />}
    </Dialog>
  );
}

function AddSyllabusForm({ student }: { student: Student }) {
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [level, setLevel] = useState(student.level || "Secondary 1");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; bad?: boolean }>({ text: "" });

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    setStatus({ text: "" });
    try {
      const doc = await addStudentSyllabus(student.id, { file, subject, level });
      setStatus(
        doc.readable
          ? { text: `Added ${doc.name}.` }
          : { text: `Added ${doc.name}, but no text could be read from it (is it a scan?), so the AI can't use it.`, bad: true }
      );
    } catch (e) {
      setStatus({ text: e instanceof Error ? e.message : "Couldn't add that file.", bad: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <LevelPicker all value={level} onChange={setLevel} />
      <Field label="Subject">
        <Select options={SUBJECTS} value={subject} onChange={(e) => setSubject(e.target.value)} />
      </Field>
      <Field label="File" hint={`PDF, Word (.docx) or text, up to ${MAX_UPLOAD_MB} MB`}>
        <Input type="file" accept={UPLOAD_FILE_TYPES} required onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </Field>
      <StatusNote tone={status.bad ? "bad" : "good"}>{status.text}</StatusNote>
      <div className="flex justify-end">
        <Button type="submit" variant="primary" disabled={busy || !file}>
          {busy ? "Adding…" : "Add to their syllabus"}
        </Button>
      </div>
    </form>
  );
}
