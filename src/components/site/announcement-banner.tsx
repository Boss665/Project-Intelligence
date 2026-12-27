import { Rocket, Wrench } from "lucide-react";
import { connection } from "next/server";
import { announcements } from "@/server/site";

const KINDS = [
  { kind: "maintenance", label: "Maintenance", icon: Wrench, tone: "bg-warn-bg text-warn-ink" },
  { kind: "launch", label: "Launch", icon: Rocket, tone: "bg-raised text-ink" },
] as const;

/** The admin's announcements, read on each visit so a change shows without a rebuild. */
export async function AnnouncementBanner() {
  await connection();
  let current: ReturnType<typeof announcements>;
  try {
    current = announcements();
  } catch (error) {
    // The website matters more than its banner.
    console.error("[site] Couldn't read the announcements:", error);
    return null;
  }
  return KINDS.filter(({ kind }) => current[kind].on).map(({ kind, label, icon: Icon, tone }) => (
    <div key={kind} role="status" className={`flex items-start justify-center gap-2.5 border-b border-line px-5 py-2.5 text-[14px] ${tone}`}>
      <Icon size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
      <p className="min-w-0 break-words">
        <span className="font-semibold">{label}: </span>
        {current[kind].message}
      </p>
    </div>
  ));
}
