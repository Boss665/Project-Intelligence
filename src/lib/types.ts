/**
 * Shapes of the data the screens read and write. The server
 * (src/server) returns these same shapes.
 */

export type TierId = "lite" | "standard" | "pro";
export type PlanId = "basic" | "pro";
export type Effort = "quick" | "balanced" | "deep";
export type Mode = "chat" | "study" | "worksheets" | "tutoring";
export type HelpLevel = "hints" | "steps" | "walkthrough";

/* ---------- Shared ---------- */

export interface Tier {
  id: TierId;
  name: string;
  blurb: string;
  enabled: boolean;
  modelId: string;
  maxReplyTokens: string;
  inputPricePerM: string;
  outputPricePerM: string;
}

export interface TierSettings {
  tiers: Tier[];
  defaultTier: TierId;
}

export interface Plan {
  id: PlanId;
  name: string;
  price: string;
  dailyMessages: number;
  tiers: TierId[];
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
}

/* ---------- Student ---------- */

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  planId: PlanId;
  region: string;
  /** School level, e.g. "Secondary 3". Sent to the AI with every message. */
  level: string;
  role: "student" | "admin";
}

export interface MyUsage {
  used: number;
  limit: number;
}

export interface Card {
  front: string;
  back: string;
}

export interface StudySet {
  id: string;
  title: string;
  subject: string;
  kind: "flashcards" | "quiz";
  cards: Card[];
}

export interface Worksheet {
  id: string;
  title: string;
  subject: string;
  level: string;
  topic: string;
  questions: string[];
  answerKey: boolean;
  /** One answer per question, when an answer key was asked for. */
  answers?: string[];
}

export interface TutoringSession {
  id: string;
  topic: string;
  subject: string;
  help: HelpLevel;
  step: number;
  totalSteps: number;
  messages: ChatMessage[];
}

export interface SyllabusDoc {
  id: string;
  name: string;
  subject: string;
  level: string;
  addedOn: string;
  sizeLabel: string;
  /** False when no text could be read from the file (e.g. a scanned PDF), so the AI can't use it. */
  readable: boolean;
  /** Where the saved file opens from. */
  url?: string;
}

export interface Project {
  id: string;
  name: string;
  chats: number;
  updatedOn: string;
}

export interface PromoResult {
  ok: boolean;
  message: string;
}

/* ---------- Admin ---------- */

export interface PendingRequest {
  id: string;
  name: string;
  email: string;
  /** School level the student picked when signing up. */
  level: string;
  requestedOn: string;
}

export interface Student {
  id: string;
  name: string;
  email: string;
  planId: PlanId;
  level: string;
  status: "active" | "suspended";
  joinedOn: string;
}

export interface GatewaySettings {
  url: string;
  keyLast4: string | null;
  autoFailover: boolean;
}

export interface Provider {
  id: string;
  name: string;
  baseUrl: string;
  keyLast4: string | null;
  models: string;
  enabled: boolean;
  lastTest: string | null;
}

/** A provider being edited. `newKey` is sent once and never read back. */
export interface ProviderDraft extends Provider {
  newKey?: string;
}

export type PromptBlock = "shared" | "lite" | "standard" | "pro";

export interface PromptVersion {
  id: string;
  block: PromptBlock;
  text: string;
  savedOn: string;
  savedBy: string;
  current: boolean;
}

export interface PromoCode {
  id: string;
  code: string;
  discountPercent: number;
  usesAllowed: number;
  used: number;
  expires: string;
  active: boolean;
}

export type UsagePeriod = "today" | "week" | "month";

export interface UsageRow {
  name: string;
  messages: number;
  tokensIn: number;
  tokensOut: number;
  cost: number;
}

export interface ProviderUsageRow {
  name: string;
  requests: number;
  failed: number;
  cost: number;
}

export interface PlanUsageRow {
  name: string;
  students: number;
  messages: number;
  cost: number;
}

export interface StudentUsageRow {
  id: string;
  name: string;
  plan: string;
  used: number;
  limit: number;
}

export interface UsageSummary {
  period: UsagePeriod;
  messages: number;
  activeStudents: number;
  estimatedCost: number;
  atCap: number;
  byTier: UsageRow[];
  byProvider: ProviderUsageRow[];
  byPlan: PlanUsageRow[];
  byStudent: StudentUsageRow[];
}

export interface SpendSettings {
  monthlyLimit: string;
  alertPercent: string;
  blockAtLimit: boolean;
}
