"use client";

import { useState } from "react";
import useSWR from "swr";
import { Button, EmptyState, ErrorNote, List, ListRow, LoadingRows, Page, PageHeader, StatusNote } from "@/components/ui/core";
import { SwitchRow, Textarea } from "@/components/ui/form";
import { getAnnouncements, getWaitlist, keys, removeFromWaitlist, saveAnnouncements } from "@/lib/api";
import type { AnnouncementKind, Announcements } from "@/lib/types";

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
  const [edits, setEdits] = useState<Announcements | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const value = edits ?? data;

  if (error) return <ErrorNote>Couldn&apos;t load the announcements.</ErrorNote>;
  if (!value) return <LoadingRows count={2} />;

  const change = (kind: AnnouncementKind, patch: Partial<Announcements[AnnouncementKind]>) => {
    setSaved(false);
    setEdits({ ...value, [kind]: { ...value[kind], ...patch } });
  };

  async function save() {
    if (!value) return;
    setBusy(true);
    try {
      await mutate(await saveAnnouncements(value), { revalidate: false });
      setEdits(null);
      setSaved(true);
    } catch {
      // The error toast already says why.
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
            onChange={(on) => change(kind, { on })}
          />
          <Textarea
            aria-label={`${title} message`}
            rows={2}
            maxLength={200}
            placeholder={example}
            value={value[kind].message}
            onChange={(e) => change(kind, { message: e.target.value })}
          />
        </div>
      ))}
      <div className="flex items-center gap-3">
        <Button variant="primary" onClick={save} disabled={busy || !edits}>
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

  async function remove(email: string) {
    if (!window.confirm(`Remove ${email} from the waitlist?`)) return;
    await removeFromWaitlist(email).catch(() => {});
    await mutate();
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold">Study waitlist{data ? ` (${data.length})` : ""}</h2>
        {data && data.length > 0 && (
          <Button
            size="sm"
            onClick={() => navigator.clipboard.writeText(data.map((entry) => entry.email).join(", ")).then(() => setCopied(true))}
          >
            {copied ? "Copied" : "Copy all emails"}
          </Button>
        )}
      </div>
      {error && <ErrorNote>Couldn&apos;t load the waitlist.</ErrorNote>}
      {isLoading && <LoadingRows count={3} />}
      {data && data.length === 0 && <EmptyState>Nobody has joined yet.</EmptyState>}
      {data && data.length > 0 && (
        <List>
          {data.map((entry) => (
            <ListRow key={entry.email} title={entry.email} meta={`Joined ${entry.joinedAt}`}>
              <Button size="sm" onClick={() => remove(entry.email)}>
                Remove
              </Button>
            </ListRow>
          ))}
        </List>
      )}
    </section>
  );
}
