"use client";

import { FileText, Mail } from "lucide-react";
import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import {
  Button,
  buttonClass,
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
import { getMe, keys, listSyllabus, removeSyllabusDoc } from "@/lib/api";
import { MAX_SYLLABUS_DOCS, MAX_UPLOAD_MB, SUPPORT_EMAIL } from "@/lib/config";

/**
 * Students don't upload syllabus files themselves: they email them, and the
 * admin adds them to the account (Users screen), so a person sees every file
 * before the AI reads it.
 */
export function SyllabusScreen() {
  const { data: docs, error, isLoading } = useSWR(keys.syllabus, listSyllabus);
  const { mutate } = useSWRConfig();
  const { data: me } = useSWR(keys.me, getMe);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  async function remove(id: string) {
    await removeSyllabusDoc(id);
    setConfirmId(null);
    mutate(keys.syllabus);
  }

  const mail = me
    ? `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Syllabus for ${me.name}`)}&body=${encodeURIComponent(
        `Account email: ${me.email}\nLevel: ${me.level}\nSubject: \n\n(Attach your syllabus files to this email.)`
      )}`
    : `mailto:${SUPPORT_EMAIL}`;

  return (
    <Page>
      <PageHeader eyebrow="Your library"
        title="Syllabus"
        description="Your syllabus documents, so your study help follows what you're taught."
      />

      <Card>
        <CardTitle
          description={`Email your syllabus to us and we'll add it here, usually within one working day. Send it from the email you sign in with and say which subject it's for. PDF, Word (.docx) or text files, up to ${MAX_UPLOAD_MB} MB each.`}
        >
          Add a document
        </CardTitle>
        <div className="flex flex-wrap items-center gap-3">
          <a href={mail} className={buttonClass("primary")}>
            <Mail size={16} aria-hidden="true" />
            Email your syllabus
          </a>
          <span className="font-mono text-[13.5px] break-all text-muted">{SUPPORT_EMAIL}</span>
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
                {!doc.readable && <Tag tone="warn">No readable text</Tag>}
                {doc.url && (
                  <a href={doc.url} target="_blank" rel="noreferrer" className={buttonClass("ghost")}>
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
