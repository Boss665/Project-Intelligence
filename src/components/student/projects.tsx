"use client";

import { Folder } from "lucide-react";
import { useState, type FormEvent } from "react";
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
import { Input } from "@/components/ui/form";
import { createProject, keys, listProjects } from "@/lib/api";

export function ProjectsScreen() {
  const { data: projects, error, isLoading } = useSWR(keys.projects, listProjects);
  const { mutate } = useSWRConfig();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await createProject(name);
      await mutate(keys.projects);
      setName("");
    } catch {
      /* the message is shown by ErrorToast */
    } finally {
      setSaving(false);
    }
  }

  return (
    <Page>
      <PageHeader eyebrow="Your library" title="Projects" description="Group your chats by subject, assignment or exam." />

      <Card>
        <CardTitle>New project</CardTitle>
        <form onSubmit={create} className="flex flex-wrap gap-3">
          <Input
            aria-label="Project name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Chemistry exam revision"
            className="w-auto flex-[1_1_240px]"
          />
          <Button type="submit" variant="primary" disabled={!name.trim() || saving}>
            {saving ? "Creating…" : "Create project"}
          </Button>
        </form>
      </Card>

      <Section title="Your projects" count={projects?.length}>
        {error && <ErrorNote>Couldn&apos;t load your projects.</ErrorNote>}
        {isLoading && <LoadingRows />}
        {projects && projects.length === 0 && <EmptyState>No projects yet.</EmptyState>}
        {projects && projects.length > 0 && (
          <List>
            {projects.map((p) => (
              <ListRow
                key={p.id}
                leading={<Folder size={20} />}
                title={p.name}
                meta={`${p.chats} ${p.chats === 1 ? "chat" : "chats"} · Updated ${p.updatedOn}`}
              />
            ))}
          </List>
        )}
      </Section>
    </Page>
  );
}
