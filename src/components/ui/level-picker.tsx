"use client";

import { SCHOOL_STAGES, openStages, stageOfLevel, type SchoolStageId } from "@/lib/config";
import { Segmented } from "./form";

/**
 * Pick a school stage (Primary, Secondary, JC), then a level in it.
 * Choosing a stage shows its levels and selects the first one. With an
 * empty value nothing is chosen yet and no levels show until a stage is
 * tapped (used on the sign-up page). Stages that aren't open yet show as
 * "Soon" and can't be picked, unless `all` (the admin's pickers).
 */
export function LevelPicker({
  label = "Level",
  value,
  onChange,
  all = false,
}: {
  label?: string;
  value: string;
  onChange: (level: string) => void;
  all?: boolean;
}) {
  const open = all ? SCHOOL_STAGES.map((s) => s.id) : openStages();
  const stageId = stageOfLevel(value);
  const stage = SCHOOL_STAGES.find((s) => s.id === stageId);

  return (
    <div role="group" aria-label={label} className="flex flex-col items-start gap-2">
      <span className="text-[13px] text-muted">{label}</span>
      <Segmented<SchoolStageId>
        label="School stage"
        hideLabel
        options={SCHOOL_STAGES.map((s) => {
          const soon = !open.includes(s.id) && s.id !== stageId;
          return { value: s.id, label: s.label, disabled: soon, badge: soon ? "Soon" : undefined };
        })}
        value={stageId ?? ("" as SchoolStageId)}
        onChange={(id) => {
          if (id === stageId) return;
          const next = SCHOOL_STAGES.find((s) => s.id === id);
          if (next) onChange(next.levels[0].name);
        }}
      />
      {stage && (
        <div
          key={stage.id}
          className="reveal-down w-full"
          // About 72px per level, so two JC levels don't stretch as wide as six Primary ones.
          style={{ maxWidth: Math.min(400, stage.levels.length * 72 + 10) }}
        >
          <Segmented
            equal
            label={`${stage.label} level`}
            hideLabel
            options={stage.levels.map((l) => ({ value: l.name, label: l.short }))}
            value={value}
            onChange={onChange}
          />
        </div>
      )}
    </div>
  );
}
