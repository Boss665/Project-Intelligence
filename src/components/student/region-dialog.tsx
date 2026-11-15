"use client";

import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button, StatusNote } from "@/components/ui/core";
import { Field, Select } from "@/components/ui/form";
import { Dialog } from "@/components/ui/overlay";
import { getMe, keys, setRegion } from "@/lib/api";
import { REGIONS } from "@/lib/config";

export function RegionDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data: me } = useSWR(keys.me, getMe);
  return (
    <Dialog open={open} onClose={onClose} title="Region selection">
      {me && open && <RegionForm key={me.region} current={me.region} onDone={onClose} />}
    </Dialog>
  );
}

function RegionForm({ current, onDone }: { current: string; onDone: () => void }) {
  const { mutate } = useSWRConfig();
  const [region, setRegionValue] = useState(current);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");

  async function save() {
    setSaving(true);
    await mutate(keys.me, setRegion(region), { revalidate: false });
    setSaving(false);
    setStatus("Saved");
    onDone();
  }

  return (
    <>
      <p className="text-[14px] text-muted">
        Your region sets the syllabus terms, spelling and methods the AI uses in its answers.
      </p>
      <Field label="Region">
        <Select options={REGIONS} value={region} onChange={(e) => setRegionValue(e.target.value)} />
      </Field>
      <div className="flex items-center justify-end gap-3">
        <StatusNote>{status}</StatusNote>
        <Button variant="primary" onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </>
  );
}
