"use client";

import { useState } from "react";
import useSWR from "swr";
import { Button, EmptyState, ErrorNote, List, ListRow, LoadingRows, Page, PageHeader, StatusNote } from "@/components/ui/core";
import { SwitchRow, Textarea } from "@/components/ui/form";
import { getAnnouncements, getWaitlist, keys, problemText, removeFromWaitlist, saveAnnouncements } from "@/lib/api";
import type { Announcement, AnnouncementEdits, AnnouncementKind, WaitlistEntry } from "@/lib/types";

const KINDS: Array<{ kind: AnnouncementKind; title: string; example: string }> = [
  { kind: "maintenance", title: "Maintenance", example: "Study and Chat will be down on Saturday from 10pm to 11pm." },
  { kind: "launch", title: "Launch", example: "Worldbuilder opens to everyone on 1 March." },
];

/** The main website: its announcements, and who is waiting for Study. */
export function WebsiteScreen() {
  return (
    <Page>
      <PageHeader eyebrow="Admin" title="Website" description="Announcements at the top of the main website, and the Study waitlist." />
      <AnnouncementsForm />
      <Waitlist />
    </Page>
  );
}

function AnnouncementsForm() {
  const { data, error, mutate } = useSWR(keys.announcements, getAnnouncements);
  const [edits, setEdits] = useState<AnnouncementEdits>({});
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState("");
  const value = data && { ...data, ...edits };

  if (error) return <ErrorNote>Couldn&apos;t load the announcements.</ErrorNote>;
  if (!data || !value) return <LoadingRows count={2} />;

  const change = (kind: AnnouncementKind, patch: Partial<Announcement>) => {
    setSaved(false);
    setProblem("");
    setEdits({ ...edits, [kind]: { was: data[kind], ...value[kind], ...patch } });
  };

  async function save() {
    setBusy(true);
    setProblem("");
    try {
      await mutate(await saveAnnouncements(edits), { revalidate: false });
      setEdits({});
      setSaved(true);
    } catch (e) {
      setProblem(problemText(e));
    }
    setBusy(false);
  }

  return (
    <section className="flex flex-col gap-5">
      {KINDS.map(({ kind, title, example }) => (
        <div key={kind} className="flex flex-col gap-2">
          <SwitchRow
            title={`Show the ${title.toLowerCase()} announcement`}
            checked={value[kind].on}
            disabled={busy}
            onChange={(on) => change(kind, { on })}
          />
          <Textarea
            aria-label={`${title} message`}
            rows={2}
            disabled={busy}
            maxLength={200}
            placeholder={example}
            value={value[kind].message}
            onChange={(e) => change(kind, { message: e.target.value })}
          />
        </div>
      ))}
      {problem && <ErrorNote>{problem}</ErrorNote>}
      <div className="flex items-center gap-3">
        <Button variant="primary" onClick={save} disabled={busy || Object.keys(edits).length === 0}>
          {busy ? "Saving…" : "Save announcements"}
        </Button>
        <StatusNote tone="good">{saved ? "Saved. The website shows it now." : ""}</StatusNote>
      </div>
    </section>
  );
}

function Waitlist() {
  const { data, error, isLoading, mutate } = useSWR(keys.waitlist, getWaitlist);
  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState("");

  async function remove(entry: WaitlistEntry) {
    if (!window.confirm(`Remove ${entry.email} from the waitlist?`)) return;
    setProblem("");
    try {
      await removeFromWaitlist(entry.id);
      await mutate();
    } catch (e) {
      setProblem(problemText(e));
    }
  }

  async function copyAll(entries: WaitlistEntry[]) {
    setProblem("");
    setCopied(false);
    try {
      await navigator.clipboard.writeText(entries.map((entry) => entry.email).join(", "));
      setCopied(true);
    } catch {
      setProblem("Couldn't copy the emails. Allow clipboard access for this site, then try again.");
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold">Study waitlist{data ? ` (${data.length})` : ""}</h2>
        {data && data.length > 0 && (
          <Button size="sm" onClick={() => copyAll(data)}>
            {copied ? "Copied" : "Copy all emails"}
          </Button>
        )}
      </div>
      {problem && <ErrorNote>{problem}</ErrorNote>}
      {error && <ErrorNote>Couldn&apos;t load the waitlist.</ErrorNote>}
      {isLoading && <LoadingRows count={3} />}
      {data && data.length === 0 && <EmptyState>Nobody has joined yet.</EmptyState>}
      {data && data.length > 0 && (
        <List>
          {data.map((entry) => (
            <ListRow key={entry.id} title={entry.email} meta={`Joined ${entry.joinedAt}`}>
              <Button size="sm" onClick={() => remove(entry)}>
                Remove
              </Button>
            </ListRow>
          ))}
        </List>
      )}
    </section>
  );
}
