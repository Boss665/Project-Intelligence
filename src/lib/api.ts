/**
 * The front end's only door to data.
 *
 * Every screen calls the functions in this file, and nothing else.
 * Right now they read and change sample data held in the browser,
 * so changes reset when the page reloads.
 *
 * To connect the real backend, replace the body of each function with a
 * call to your server (for example `fetch("/api/students")`) that returns
 * the same shape. The screens do not need to change.
 *
 * API keys never pass through here in plain text after saving: the server
 * stores them and sends back only their last 4 characters.
 */
import { DEFAULT_PROMPTS } from "./prompts";
import { createSampleDb, USAGE_SCALE } from "./sample-data";
import type {
  Card,
  ChatMessage,
  CurrentUser,
  Effort,
  GatewaySettings,
  HelpLevel,
  Mode,
  MyUsage,
  PendingRequest,
  Plan,
  PlanId,
  PromoCode,
  PromoResult,
  PromptBlock,
  PromptVersion,
  Project,
  Provider,
  ProviderDraft,
  SpendSettings,
  Student,
  StudySet,
  SyllabusDoc,
  TierId,
  TierSettings,
  TutoringSession,
  UsagePeriod,
  UsageSummary,
  Worksheet,
} from "./types";

/** Keys the screens use to cache each kind of data (see `useSWR`). */
export const keys = {
  me: "me",
  myUsage: "my-usage",
  tiers: "tiers",
  plans: "plans",
  studySets: "study-sets",
  worksheets: "worksheets",
  sessions: "tutoring-sessions",
  syllabus: "syllabus",
  projects: "projects",
  pending: "admin/pending",
  students: "admin/students",
  gateway: "admin/gateway",
  providers: "admin/providers",
  promptVersions: "admin/prompt-versions",
  promoCodes: "admin/promo-codes",
  spend: "admin/spend",
  usage: (period: UsagePeriod) => ["admin/usage", period] as const,
};

/* ---------- sample plumbing ---------- */

const db = createSampleDb();
let seq = 1000;
const newId = (prefix: string) => `${prefix}${++seq}`;
const copy = <T,>(value: T): T => structuredClone(value);
const wait = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms));

function today() {
  return new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function now() {
  return new Date().toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function last4(key: string) {
  return key.trim().slice(-4);
}

/* ---------- student: account ---------- */

export async function getMe(): Promise<CurrentUser> {
  await wait(100);
  return copy(db.me);
}

/** Saves the student's region and school level. */
export async function saveRegionAndLevel(input: { region: string; level: string }): Promise<CurrentUser> {
  await wait();
  db.me.region = input.region;
  db.me.level = input.level;
  return copy(db.me);
}

export async function getMyUsage(): Promise<MyUsage> {
  await wait(100);
  return copy(db.myUsage);
}

export async function getTierSettings(): Promise<TierSettings> {
  await wait(100);
  return copy(db.tierSettings);
}

export async function getPlans(): Promise<Plan[]> {
  await wait(100);
  return copy(db.plans);
}

/* ---------- student: chat ---------- */

export interface SendMessageInput {
  mode: Mode;
  tier: TierId;
  effort: Effort;
  text: string;
  history: ChatMessage[];
}

/** Sends a message and returns the AI's reply. Sample: a canned reply. */
export async function sendMessage(input: SendMessageInput): Promise<ChatMessage> {
  await wait(900);
  if (db.myUsage.used >= db.myUsage.limit) {
    throw new Error("You've reached today's message limit. It resets at midnight.");
  }
  db.myUsage.used += 1;
  const tierName = db.tierSettings.tiers.find((t) => t.id === input.tier)?.name ?? input.tier;
  return {
    id: newId("m"),
    role: "assistant",
    text:
      `This is a sample reply from the ${tierName} tier (${input.effort} effort). ` +
      `Once the app server is connected, the AI's real answer to "${input.text.slice(0, 80)}${
        input.text.length > 80 ? "…" : ""
      }" will appear here.`,
  };
}

/* ---------- student: study sets ---------- */

export async function listStudySets(): Promise<StudySet[]> {
  await wait();
  return copy(db.studySets);
}

export async function createStudySet(input: {
  notes: string;
  kind: StudySet["kind"];
  fileName?: string;
}): Promise<StudySet> {
  await wait(800);
  const lines = input.notes
    .split(/\n|(?<=[.?!])\s+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 8);
  const cards: Card[] = (lines.length ? lines : ["[Your notes]"]).map((line) => ({
    front: input.kind === "quiz" ? `Sample question about: ${line}` : line,
    back: "Sample answer. The AI writes the real one once it's connected.",
  }));
  const set: StudySet = {
    id: newId("s"),
    title: input.fileName ?? (lines[0] ?? "New study set").slice(0, 40),
    subject: "[Subject]",
    kind: input.kind,
    cards,
  };
  db.studySets.unshift(set);
  return copy(set);
}

export async function deleteStudySet(id: string): Promise<void> {
  await wait();
  db.studySets = db.studySets.filter((s) => s.id !== id);
}

/* ---------- student: worksheets ---------- */

export async function listWorksheets(): Promise<Worksheet[]> {
  await wait();
  return copy(db.worksheets);
}

export async function createWorksheet(input: {
  subject: string;
  level: string;
  topic: string;
  count: number;
  answerKey: boolean;
}): Promise<Worksheet> {
  await wait(900);
  const topic = input.topic.trim() || "[Topic]";
  const sheet: Worksheet = {
    id: newId("w"),
    title: `${topic} practice`,
    subject: input.subject,
    level: input.level,
    topic,
    answerKey: input.answerKey,
    questions: Array.from(
      { length: input.count },
      (_, i) => `Sample question ${i + 1} on ${topic}. The AI writes the real question once it's connected.`
    ),
  };
  db.worksheets.unshift(sheet);
  return copy(sheet);
}

/* ---------- student: tutoring ---------- */

export async function listSessions(): Promise<TutoringSession[]> {
  await wait();
  return copy(db.sessions);
}

const HELP_REPLY: Record<HelpLevel, string> = {
  hints: "Here's a hint to get you started",
  steps: "Let's take the first step together",
  walkthrough: "Let's walk through it in full",
};

export async function startSession(input: {
  subject: string;
  help: HelpLevel;
  question: string;
}): Promise<TutoringSession> {
  await wait(900);
  const session: TutoringSession = {
    id: newId("t"),
    topic: input.question.slice(0, 48) || "[Session topic]",
    subject: input.subject,
    help: input.help,
    step: 1,
    totalSteps: 4,
    messages: [
      { id: newId("m"), role: "user", text: input.question },
      {
        id: newId("m"),
        role: "assistant",
        text: `Sample tutor step 1: ${HELP_REPLY[input.help]}. What do you already know about this question?`,
      },
    ],
  };
  db.sessions.unshift(session);
  return copy(session);
}

export async function replyInSession(id: string, text: string): Promise<TutoringSession> {
  await wait(900);
  const session = db.sessions.find((s) => s.id === id);
  if (!session) throw new Error("Session not found");
  session.messages.push({ id: newId("m"), role: "user", text });
  session.step = Math.min(session.step + 1, session.totalSteps);
  session.messages.push({
    id: newId("m"),
    role: "assistant",
    text:
      session.step < session.totalSteps
        ? `Sample tutor step ${session.step}: good thinking. What would you try next?`
        : "Sample final step: that's the answer. Want to try a similar question on your own?",
  });
  return copy(session);
}

/* ---------- student: syllabus ---------- */

export async function listSyllabus(): Promise<SyllabusDoc[]> {
  await wait();
  return copy(db.syllabus);
}

function sizeLabel(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export async function addSyllabusDoc(input: { file: File; subject: string; level: string }): Promise<SyllabusDoc> {
  await wait(700);
  const doc: SyllabusDoc = {
    id: newId("d"),
    name: input.file.name,
    subject: input.subject,
    level: input.level,
    addedOn: today(),
    sizeLabel: sizeLabel(input.file.size),
    url: URL.createObjectURL(input.file),
  };
  db.syllabus.unshift(doc);
  return { ...doc };
}

export async function removeSyllabusDoc(id: string): Promise<void> {
  await wait();
  const doc = db.syllabus.find((d) => d.id === id);
  if (doc?.url) URL.revokeObjectURL(doc.url);
  db.syllabus = db.syllabus.filter((d) => d.id !== id);
}

/* ---------- student: projects ---------- */

export async function listProjects(): Promise<Project[]> {
  await wait();
  return copy(db.projects);
}

export async function createProject(name: string): Promise<Project> {
  await wait();
  const project: Project = { id: newId("p"), name: name.trim(), chats: 0, updatedOn: today() };
  db.projects.unshift(project);
  return copy(project);
}

/* ---------- student: plans ---------- */

export async function applyPromoCode(code: string): Promise<PromoResult> {
  await wait(600);
  const found = db.promoCodes.find((c) => c.code.toLowerCase() === code.trim().toLowerCase());
  if (!found) return { ok: false, message: "That code isn't valid. Check the spelling and try again." };
  if (!found.active || found.used >= found.usesAllowed) {
    return { ok: false, message: "That code has expired or has no uses left." };
  }
  return { ok: true, message: `Code applied: ${found.discountPercent}% off your next bill.` };
}

/* ---------- admin: users ---------- */

export async function listPending(): Promise<PendingRequest[]> {
  await wait();
  return copy(db.pending);
}

export async function approveRequest(id: string): Promise<void> {
  await wait();
  const request = db.pending.find((r) => r.id === id);
  if (!request) return;
  db.pending = db.pending.filter((r) => r.id !== id);
  db.students.push({
    id: newId("st"),
    name: request.name,
    email: request.email,
    planId: "basic",
    status: "active",
    joinedOn: today(),
  });
}

export async function declineRequest(id: string): Promise<void> {
  await wait();
  db.pending = db.pending.filter((r) => r.id !== id);
}

export async function listStudents(): Promise<Student[]> {
  await wait();
  return copy(db.students);
}

export async function updateStudent(
  id: string,
  changes: Partial<Pick<Student, "planId" | "status">>
): Promise<void> {
  await wait();
  db.students = db.students.map((s) => (s.id === id ? { ...s, ...changes } : s));
}

export async function removeStudent(id: string): Promise<void> {
  await wait();
  db.students = db.students.filter((s) => s.id !== id);
}

/* ---------- admin: gateway and providers ---------- */

export async function getGateway(): Promise<GatewaySettings> {
  await wait();
  return copy(db.gateway);
}

export async function saveGateway(input: { url: string; autoFailover: boolean; newKey?: string }): Promise<GatewaySettings> {
  await wait();
  db.gateway.url = input.url.trim();
  db.gateway.autoFailover = input.autoFailover;
  if (input.newKey?.trim()) db.gateway.keyLast4 = last4(input.newKey);
  return copy(db.gateway);
}

export async function testConnection(target: { url: string }): Promise<string> {
  await wait(800);
  if (!target.url.trim()) return "Add an address first";
  return `Sample check passed at ${now()}`;
}

export async function listProviders(): Promise<Provider[]> {
  await wait();
  return copy(db.providers);
}

export async function saveProviders(drafts: ProviderDraft[]): Promise<Provider[]> {
  await wait(500);
  db.providers = drafts.map(({ newKey, ...provider }) => ({
    ...provider,
    keyLast4: newKey?.trim() ? last4(newKey) : provider.keyLast4,
  }));
  return copy(db.providers);
}

/* ---------- admin: AI tiers ---------- */

export async function saveTierSettings(settings: TierSettings): Promise<TierSettings> {
  await wait(500);
  db.tierSettings = copy(settings);
  return copy(db.tierSettings);
}

/* ---------- admin: system prompts ---------- */

export async function listPromptVersions(): Promise<PromptVersion[]> {
  await wait();
  return copy(db.promptVersions);
}

export async function savePromptVersion(block: PromptBlock, text: string): Promise<PromptVersion> {
  await wait(500);
  db.promptVersions = db.promptVersions.map((v) => (v.block === block ? { ...v, current: false } : v));
  const version: PromptVersion = {
    id: newId(`v-${block}-`),
    block,
    text,
    savedOn: now(),
    savedBy: "[Admin name]",
    current: true,
  };
  db.promptVersions.unshift(version);
  return copy(version);
}

export async function restorePromptVersion(id: string): Promise<PromptVersion> {
  const old = db.promptVersions.find((v) => v.id === id);
  if (!old) throw new Error("Version not found");
  return savePromptVersion(old.block, old.text);
}

/** The text the app ships with, for a "reset to default" button. */
export function defaultPromptText(block: PromptBlock) {
  return DEFAULT_PROMPTS[block];
}

/* ---------- admin: plans and promo codes ---------- */

export async function savePlans(plans: Plan[]): Promise<Plan[]> {
  await wait(500);
  db.plans = copy(plans);
  db.myUsage.limit = db.plans.find((p) => p.id === db.me.planId)?.dailyMessages ?? db.myUsage.limit;
  return copy(db.plans);
}

export async function listPromoCodes(): Promise<PromoCode[]> {
  await wait();
  return copy(db.promoCodes);
}

export async function addPromoCode(input: Omit<PromoCode, "id" | "used" | "active">): Promise<PromoCode> {
  await wait();
  const code: PromoCode = { ...input, id: newId("c"), used: 0, active: true };
  db.promoCodes.unshift(code);
  return copy(code);
}

export async function setPromoActive(id: string, active: boolean): Promise<void> {
  await wait();
  db.promoCodes = db.promoCodes.map((c) => (c.id === id ? { ...c, active } : c));
}

export async function deletePromoCode(id: string): Promise<void> {
  await wait();
  db.promoCodes = db.promoCodes.filter((c) => c.id !== id);
}

/* ---------- admin: usage ---------- */

export async function getUsage(period: UsagePeriod): Promise<UsageSummary> {
  await wait();
  const k = USAGE_SCALE[period];
  const planName = (id: PlanId) => db.plans.find((p) => p.id === id)?.name ?? id;
  const active = db.students.filter((s) => s.status === "active");
  const byTier = [
    { name: "Lite", messages: 120 * k, tokensIn: 48_000 * k, tokensOut: 31_000 * k, cost: 0.06 * k },
    { name: "Standard", messages: 310 * k, tokensIn: 190_000 * k, tokensOut: 240_000 * k, cost: 1.9 * k },
    { name: "Pro", messages: 45 * k, tokensIn: 52_000 * k, tokensOut: 88_000 * k, cost: 2.4 * k },
  ];
  const messages = byTier.reduce((sum, row) => sum + row.messages, 0);
  const cost = byTier.reduce((sum, row) => sum + row.cost, 0);
  const fills = [0.85, 0.6, 0.35, 0.2, 0.1];
  const byStudent = db.students.map((s, i) => {
    const limit = db.plans.find((p) => p.id === s.planId)?.dailyMessages ?? 0;
    return { id: s.id, name: s.name, plan: planName(s.planId), used: Math.round(limit * (fills.at(i) ?? 0.05)), limit };
  });
  return {
    period,
    messages,
    activeStudents: active.length,
    estimatedCost: cost,
    atCap: byStudent.filter((s) => s.used >= s.limit).length,
    byTier,
    byProvider: db.providers.map((p, i) => {
      const share = [0.7, 0.25, 0.05].at(i) ?? 0;
      return { name: p.name, requests: Math.round(messages * share), failed: [3, 1, 0].at(i) ?? 0, cost: cost * share };
    }),
    byPlan: db.plans.map((p) => {
      const count = db.students.filter((s) => s.planId === p.id).length;
      const share = p.id === "pro" ? 0.35 : 0.65;
      return { name: p.name, students: count, messages: Math.round(messages * share), cost: cost * share };
    }),
    byStudent,
  };
}

export async function getSpendSettings(): Promise<SpendSettings> {
  await wait();
  return copy(db.spend);
}

export async function saveSpendSettings(settings: SpendSettings): Promise<SpendSettings> {
  await wait(500);
  db.spend = copy(settings);
  return copy(db.spend);
}
