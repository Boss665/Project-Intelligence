"use client";

import { MapPin } from "lucide-react";
import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button, StatusNote } from "@/components/ui/core";
import { LevelPicker } from "@/components/ui/level-picker";
import { Dialog } from "@/components/ui/overlay";
import { getMe, keys, saveRegionAndLevel } from "@/lib/api";
import { REGIONS } from "@/lib/config";

export function RegionDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data: me } = useSWR(keys.me, getMe);
  return (
    <Dialog open={open} onClose={onClose} title="Region & level">
      {me && open && (
        <RegionForm key={`${me.region}-${me.level}`} region={me.region} level={me.level} onDone={onClose} />
      )}
    </Dialog>
  );
}

function RegionForm({ region, level: savedLevel, onDone }: { region: string; level: string; onDone: () => void }) {
  const { mutate } = useSWRConfig();
  const [level, setLevel] = useState(savedLevel);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // Singapore is the only region for now; keep a saved region if it is still offered.
  const regionToSave = REGIONS.includes(region) ? region : REGIONS[0];

  async function save() {
    setSaving(true);
    setError("");
    try {
      await mutate(keys.me, saveRegionAndLevel({ region: regionToSave, level }), { revalidate: false });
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
        The AI uses your region and level to match the syllabus, terms and methods you&apos;re taught.
      </p>

      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] text-muted">Region</span>
        <div className="flex min-h-11 items-center justify-between gap-3 rounded-[10px] border border-line bg-canvas px-3">
          <span className="flex items-center gap-2">
            <MapPin size={16} className="text-silver" aria-hidden="true" />
            {regionToSave}
          </span>
          <span className="text-xs text-muted">More regions later</span>
        </div>
      </div>

      <LevelPicker label="Your level" value={level} onChange={setLevel} />

      <div className="flex items-center justify-end gap-3">
        <StatusNote tone="bad">{error}</StatusNote>
        <Button variant="primary" onClick={save} disabled={saving || level === savedLevel}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </>
  );
}
