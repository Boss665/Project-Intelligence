"use client";

import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button, StatusNote } from "@/components/ui/core";
import { Field, Input, Segmented, Textarea } from "@/components/ui/form";
import { Dialog } from "@/components/ui/overlay";
import { getMe, keys, saveProfile } from "@/lib/api";
import { stageOfLevel } from "@/lib/config";
import { PROFILE_LIMITS, STREAMS, STYLES } from "@/lib/profile";
import type { CurrentUser, ExplainStyle, Stream, StudentProfile } from "@/lib/types";

/** Settings > Profile: the student's name and what the AI should know about them. */
export function ProfileDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data: me } = useSWR(keys.me, getMe);
  return (
    <Dialog open={open} onClose={onClose} title="Profile">
      {me && open && <ProfileForm key={JSON.stringify([me.name, me.profile, me.level])} me={me} onDone={onClose} />}
    </Dialog>
  );
}

function ProfileForm({ me, onDone }: { me: CurrentUser; onDone: () => void }) {
  const { mutate } = useSWRConfig();
  const [name, setName] = useState(me.name);
  const [profile, setProfile] = useState<StudentProfile>(me.profile);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const stage = stageOfLevel(me.level);
  const streams = stage ? STREAMS[stage] : [];
  // A course saved for another stage (e.g. G2 after moving to JC) shows as not set.
  const stream = streams.some((s) => s.value === profile.stream) ? profile.stream : "";
  const set = <K extends keyof StudentProfile>(key: K, value: StudentProfile[K]) => setProfile((p) => ({ ...p, [key]: value }));
  const dirty = name.trim() !== me.name || JSON.stringify({ ...profile, stream }) !== JSON.stringify(me.profile);

  async function save() {
    setSaving(true);
    setError("");
    try {
      await mutate(keys.me, saveProfile({ name: name.trim(), profile: { ...profile, stream } }), { revalidate: false });
      onDone();
    } catch {
      setError("Couldn't save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <p className="text-[14px] text-muted">
        Help the AI fit its help to you. Everything except your name is optional. Please don&apos;t add your school,
        address or contact details.
      </p>

      <Field label="Your name">
        <Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      </Field>

      <Field label="What should the AI call you?" hint="A first name or nickname.">
        <Input
          value={profile.nickname}
          maxLength={PROFILE_LIMITS.nickname}
          placeholder="e.g. Mei"
          onChange={(e) => set("nickname", e.target.value)}
        />
      </Field>

      {streams.length > 0 && (
        <Segmented<Stream>
          label={stage === "primary" ? "Maths and Science course" : "Subject level"}
          options={[{ value: "", label: "Not set" }, ...streams.map((s) => ({ value: s.value, label: s.label }))]}
          value={stream}
          onChange={(v) => set("stream", v)}
        />
      )}

      <Segmented<ExplainStyle>
        label="How should explanations feel?"
        options={STYLES}
        value={profile.style}
        onChange={(v) => set("style", v)}
      />

      <Field label="Things you like" hint="The AI may use these in examples now and then.">
        <Input
          value={profile.interests}
          maxLength={PROFILE_LIMITS.interests}
          placeholder="e.g. football, baking, Minecraft"
          onChange={(e) => set("interests", e.target.value)}
        />
      </Field>

      <Field label="What are you working towards?" hint={`${profile.goals.length}/${PROFILE_LIMITS.goals}`}>
        <Textarea
          rows={2}
          value={profile.goals}
          maxLength={PROFILE_LIMITS.goals}
          placeholder="e.g. PSLE this year; fractions and comprehension feel hard"
          onChange={(e) => set("goals", e.target.value)}
        />
      </Field>

      <div className="flex items-center justify-end gap-3">
        <StatusNote tone="bad">{error}</StatusNote>
        <Button variant="primary" onClick={save} disabled={saving || !dirty || !name.trim()}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </>
  );
}
