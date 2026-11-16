/**
 * The student's profile (Settings > Profile): a nickname, course, interests,
 * goals and explanation style. Used by the profile screen and by the server,
 * which cleans every profile with cleanProfile() before saving or sending it
 * to the AI.
 */
import type { SchoolStageId } from "./config";
import type { ExplainStyle, Stream, StudentProfile } from "./types";

export const DEFAULT_PROFILE: StudentProfile = {
  nickname: "",
  stream: "",
  interests: "",
  goals: "",
  style: "balanced",
};

/** Longest text allowed in each free-text field, in characters. */
export const PROFILE_LIMITS = { nickname: 30, interests: 120, goals: 160 } as const;

/** The courses a student can pick at each stage. JC has none: subjects are H1/H2/H3 instead. */
export const STREAMS: Record<SchoolStageId, ReadonlyArray<{ value: Stream; label: string; hint: string }>> = {
  primary: [
    { value: "Standard", label: "Standard", hint: "Standard Maths and Science" },
    { value: "Foundation", label: "Foundation", hint: "Foundation Maths or Science (P5–P6)" },
  ],
  secondary: [
    { value: "G1", label: "G1", hint: "" },
    { value: "G2", label: "G2", hint: "" },
    { value: "G3", label: "G3", hint: "" },
  ],
  jc: [],
};

export const STYLES: ReadonlyArray<{ value: ExplainStyle; label: string }> = [
  { value: "simple", label: "Keep it simple" },
  { value: "balanced", label: "Balanced" },
  { value: "detailed", label: "Go into detail" },
];

const ALL_STREAMS = new Set<string>(Object.values(STREAMS).flatMap((list) => list.map((s) => s.value)));

/** Strips line breaks and extra spaces, then cuts to `limit` characters. */
function oneLine(value: unknown, limit: number) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, limit) : "";
}

/** Turns anything (saved JSON, a request body) into a safe, complete profile. */
export function cleanProfile(input: unknown): StudentProfile {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const stream = typeof raw.stream === "string" && ALL_STREAMS.has(raw.stream) ? (raw.stream as Stream) : "";
  const style = STYLES.some((s) => s.value === raw.style) ? (raw.style as ExplainStyle) : DEFAULT_PROFILE.style;
  return {
    nickname: oneLine(raw.nickname, PROFILE_LIMITS.nickname),
    stream,
    interests: oneLine(raw.interests, PROFILE_LIMITS.interests),
    goals: oneLine(raw.goals, PROFILE_LIMITS.goals),
    style,
  };
}
