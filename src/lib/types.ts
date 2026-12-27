import type { ShopItem } from "./shop";

/**
 * Shapes of the data the screens read and write. The server
 * (src/server) returns these same shapes.
 */

export type TierId = "lite" | "standard" | "pro";
/**
 * The app ships with "trial" (the free trial; nobody buys it), "studylite",
 * "standard", "plus" and "contributor" (not sold). The admin can add more on Plans & limits.
 */
export type PlanId = string;
/** The Nightfall products: Study (app.), Chat (chat.) and Worldbuilder (worldbuilder.). */
export type Product = "study" | "chat" | "world";
/** The usage limits each plan has. "total" never resets (used by the free trial). */
export type LimitWindow = "fiveHour" | "daily" | "weekly" | "total";
export type Effort = "quick" | "balanced" | "deep";
/** chat is study help on the home screen; general is the everyday chat; world is Worldbuilder. */
export type Mode = "chat" | "general" | "world" | "study" | "worksheets" | "tutoring";
export type HelpLevel = "hints" | "steps" | "walkthrough";
/**
 * student: signed up on Study, with a school level; a parent pays.
 * member: signed up on the Chat site; pays for themselves.
 */
export type Role = "student" | "admin" | "parent" | "member";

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
  /** With credit pricing: the provider's multiplier for this tier's model, e.g. "0.5". */
  creditMultiplier?: string;
  /** How much each token on this tier counts against plan limits, e.g. "2" for Standard. */
  usageMultiplier: string;
}

export interface TierSettings {
  tiers: Tier[];
  defaultTier: TierId;
  /**
   * The model that reads scanned papers and photos for the question bank.
   * It must accept images. Empty: the Pro tier's model.
   */
  visionModelId?: string;
  /** How the provider charges: input/output prices per tier ("split", the default) or credits x a model multiplier. */
  pricing?: "split" | "credits";
  /** With credit pricing: the price of 1M tokens at 1x, in the cost currency. Empty: DEFAULT_CREDIT_PRICE_PER_M. */
  creditPricePerM?: string;
}

export interface Plan {
  id: PlanId;
  name: string;
  price: string;
  /**
   * Usage limits, in usage units: each token (in + out) times its tier's
   * usage multiplier. 0 means no limit for that window.
   */
  limits: Record<LimitWindow, number>;
  tiers: TierId[];
  /** Whether the plan includes the Tutoring tool. */
  tutoring: boolean;
  /** Whether the plan includes question-bank practice (drills). Missing on older saved plans: yes. */
  practice?: boolean;
  /** Whether the plan includes every test paper; false means L1 (easiest) papers only. Missing: every paper. */
  allPapers?: boolean;
  /** Usage counts this many times over during peak hours (PEAK_HOURS); 1 or missing: no peak rate. */
  peakMultiplier?: number;
  /** Most saved Chat conversations at once. Missing on older saved plans: DEFAULT_OPEN_CHATS then. */
  openChats?: number;
  /** Which products the plan covers. Missing on older saved plans: both. */
  products?: Product[];
}

/** A saved Chat conversation, as listed in the sidebar. */
export interface ChatSummary {
  id: string;
  title: string;
  updatedAt: number;
}

export interface ChatList {
  chats: ChatSummary[];
  /** How many the student's plan allows at once. */
  limit: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  /** On the AI's chat replies: the conversation it belongs to, sent back with the next message. */
  chatId?: string;
}

/* ---------- Student ---------- */

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  planId: PlanId;
  region: string;
  /** School level, e.g. "O Levels". Sent to the AI with every message. */
  level: string;
  role: Role;
  profile: StudentProfile;
  /** Whether a student can use the AI right now: on a free trial, paid up, or ended. */
  access: AccessInfo;
  /** Code a parent enters to link this student to their parent account. Students only. */
  linkCode: string;
  /** The linked parent's name, or "" if no parent is linked. */
  parentName: string;
  /** Whether signing in needs a code from an authenticator app. */
  twoFactor: boolean;
  /** Admins only: whether the admin panel stays locked until two-step sign-in is on. */
  twoFactorRequired?: boolean;
}

/**
 * A student's access to the AI. "trial" and "paid" run until `until`
 * (epoch ms); "ended" means a parent needs to pay; "staff" is for admins and
 * parents, who aren't billed.
 */
export interface AccessInfo {
  kind: "trial" | "paid" | "ended" | "staff";
  until: number | null;
}

/* ---------- Parents and payments ---------- */

export type PaymentStatus = "waiting" | "confirmed" | "rejected" | "cancelled";

/** A parent's payment for one child's plan: online through Stripe, or a PayNow transfer an admin confirms. */
export interface Payment {
  id: string;
  /** Short code the parent puts in the PayNow reference, e.g. "NS-7KQ2MX". */
  reference: string;
  childId: string;
  childName: string;
  parentName: string;
  parentEmail: string;
  planId: PlanId;
  planName: string;
  /** e.g. "S$5", copied from the plan's price when the parent asked. */
  amount: string;
  status: PaymentStatus;
  /** "stripe": paid online and confirmed automatically; "paynow": a transfer the admin confirms. */
  method: "stripe" | "paynow";
  /** Part of a card subscription (its first payment or a renewal). */
  subscription: boolean;
  createdOn: string;
  decidedOn: string | null;
  /** A refund asked for on this payment, if any. */
  refund: PaymentRefund | null;
}

/** A refund on a payment (see src/lib/refunds.ts for the policy). */
export interface PaymentRefund {
  status: "requested" | "processing" | "refunded" | "declined";
  /** What comes back, after the administrative fee, e.g. "S$8.50". */
  amount: string;
  /** Share of the plan's usage used when it was asked for. */
  usedPercent: number;
  reason: string;
  /** The admin's note, e.g. why it was declined. */
  note: string;
  requestedOn: string | null;
  decidedOn: string | null;
}

/** A card subscription that renews a plan automatically, on the payer's Family or Plans page. */
export interface Subscription {
  id: string;
  childId: string;
  childName: string;
  planName: string;
  /** What each renewal charges, e.g. "S$11". */
  amount: string;
  /** "card-problem": the last renewal failed and Stripe is retrying the card. */
  status: "active" | "card-problem";
  /** False once renewal is turned off: it ends on periodEnd. */
  renews: boolean;
  /** When the paid period ends (and the next renewal is charged, if it renews). */
  periodEnd: string;
}

/** A recent payment on the payer's Family or Plans page, and whether it can be refunded. */
export interface RefundOffer {
  payment: Payment;
  eligible: boolean;
  /** Why it can't be refunded; empty when it can. */
  reason: string;
  /** What would come back (or did), after the administrative fee. */
  amount: string;
  usedPercent: number;
  /** When the refund window closes, epoch ms. */
  closesAt: number;
}

/** One child on the parent's Family page. */
export interface FamilyChild {
  id: string;
  name: string;
  email: string;
  level: string;
  planId: PlanId;
  status: "waiting" | "active" | "suspended";
  access: AccessInfo;
  windows: UsageWindow[];
  /** A payment the parent has marked as paid that an admin hasn't confirmed yet. */
  waitingPayment: Payment | null;
  /** Unused full resets the child has, and whether one would clear anything now. */
  fullResets: number;
  /** Whether the child's plan has limits a full reset clears (not a trial's total). */
  resettable: boolean;
}

/** How parents pay and how long trials are, set on the admin Payments screen. */
export interface BillingSettings {
  trialDays: number;
  /** The plan a student is on during the free trial. */
  trialPlan: PlanId;
  /** The plan someone who signed up on the Chat site is on during the free trial. */
  chatTrialPlan: PlanId;
  /** Days of access each confirmed payment adds. */
  paidDays: number;
  payNowName: string;
  /** PayNow UEN or mobile number. */
  payNowNumber: string;
  /** Extra line shown to parents, e.g. "We confirm payments within a day." */
  note: string;
  /** Whether the manual PayNow transfer (confirmed by an admin) is offered. Online payment is on whenever Stripe is set up. */
  manualPayNow: boolean;
  /** The price of a full limit reset, which parents buy online; "" to not sell them. */
  resetPrice: string;
}

export interface FamilyOverview {
  children: FamilyChild[];
  billing: BillingSettings;
  /** Whether paying online through Stripe is set up. */
  online: boolean;
  /** Recent payments and whether each can still be refunded. */
  refunds: RefundOffer[];
  /** Card subscriptions that renew children's plans. */
  subscriptions: Subscription[];
}

/** Course within a stage: Standard/Foundation in Primary (P5–P6), G1–G3 in Secondary. Empty if not set. */
export type PrimaryStream = "Standard" | "Foundation";
export type SecondaryStream = "G1" | "G2" | "G3";
export type Stream = PrimaryStream | SecondaryStream | "";

/** How the AI should pitch its explanations to this student. */
export type ExplainStyle = "simple" | "balanced" | "detailed";

/**
 * What the student has told the app about themselves, to personalise the AI.
 * Everything is optional and sent to the AI with each message.
 */
export interface StudentProfile {
  /** What the AI calls the student. */
  nickname: string;
  stream: Stream;
  /** Hobbies the AI can use for examples, e.g. "football, cats". */
  interests: string;
  /** What they're working towards, e.g. "PSLE, weak at fractions". */
  goals: string;
  style: ExplainStyle;
}

/** One usage limit and how much of it has been used. */
export interface UsageWindow {
  window: LimitWindow;
  /** e.g. "5-hour", "Today", "This week". */
  label: string;
  used: number;
  /** 0 means no limit. */
  limit: number;
  /** Units added to the limit by AI boosts bought with points. */
  boost?: number;
  /** When usage in this window next drops (epoch ms), or null if nothing is used. */
  resetsAt: number | null;
}

export interface MyUsage {
  windows: UsageWindow[];
}

/** A limit reset: "fiveHour" clears the 5-hour limit; "full" clears the 5-hour, daily and weekly limits. Never a trial's total. */
export type ResetKind = "fiveHour" | "full";
export type ResetSource = "points" | "payment" | "admin" | "code";

export interface LimitReset {
  id: string;
  kind: ResetKind;
  source: ResetSource;
  gotAt: number;
  /** Seven days after it was got; an unused reset is gone after this. */
  expiresAt: number;
}

export interface MyResets {
  resets: LimitReset[];
  /** Which kinds would clear something now (the plan has that limit and some of it is used). */
  usable: Record<ResetKind, boolean>;
}

/** A shared code an admin makes: each student can use it once, until its uses run out. */
export interface ResetCode {
  id: string;
  code: string;
  kind: ResetKind;
  usesAllowed: number;
  used: number;
  note: string;
  active: boolean;
  createdOn: string;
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

/**
 * mcq: 4 options, one correct. short: a one-line answer. structured: needs
 * working or several steps, may have parts (a), (b). open: an answer in
 * sentences (explain, describe, write). word: a word problem, an everyday
 * situation that takes two or more steps to solve, may have parts.
 */
export type QuestionType = "mcq" | "short" | "structured" | "open" | "word";
/** Which kinds of question a worksheet asks for. */
export type QuestionMix = "mixed" | "mcq" | "open";

export interface WorksheetQuestion {
  type: QuestionType;
  /** The question; may use **bold** for key words. */
  text: string;
  /** MCQ only: the four options, without numbering. */
  options?: string[];
  /** Structured and word problems only: sub-questions (a), (b)…, without the letters. */
  parts?: string[];
  marks: number;
}

export interface Worksheet {
  id: string;
  title: string;
  subject: string;
  level: string;
  topic: string;
  questions: WorksheetQuestion[];
  answerKey: boolean;
  /** One answer per question, when an answer key was asked for. */
  answers?: string[];
}

/* ---------- Question bank (admin) ---------- */

/** 1 easy, 2 medium, 3 hard. */
export type Difficulty = 1 | 2 | 3;
/** review: waiting for an admin to approve it; live: students can be given it. */
export type BankStatus = "review" | "live";
/** bank: typed in by an admin; upload: read from an uploaded file; ai: written by the AI to fill a gap. */
export type BankSource = "bank" | "upload" | "ai" | "template";

/** How one blank in a question template gets its value. */
export type TemplateVar = { pick: Array<string | number> } | { min: number; max: number; step?: number } | { calc: string };

/**
 * A question pattern whose numbers change each time. The app works out the
 * answer from the formula, so it is always right.
 */
export interface TemplateSpec {
  topic: string;
  difficulty: Difficulty;
  type: "short" | "mcq" | "word";
  /** The question, with {formulas} in braces, e.g. "{name} has ${a}." */
  text: string;
  /** Each blank's values, picked in order (a calc can use the ones before it). */
  vars: Record<string, TemplateVar>;
  /** Formulas that must all be true, e.g. "a > b" or "isWhole(a / 4)". */
  rules: string[];
  /** The formula for the correct answer. */
  answer: string;
  /** How the answer is written, with {answer} for its value, e.g. "${money(answer)}". */
  answerText: string;
  /** Multiple choice only: formulas for the wrong options. */
  distractors?: string[];
  /** A worked explanation, with {formulas}. */
  explanation?: string;
  marks: number;
}

export type TemplateStatus = "review" | "live" | "retired";

export interface QuestionTemplate extends TemplateSpec {
  id: string;
  subject: string;
  level: string;
  status: TemplateStatus;
  createdAt: number;
  /** A few questions made from it, so the admin can check it. */
  samples: Array<{ text: string; options?: string[]; answer: string }>;
  /** Questions made from it so far. */
  made: number;
}

/** Why a student reported a question. */
export type ReportReason = "wrong-answer" | "unclear" | "mistake" | "other";

/** One student's report on a question. */
export interface QuestionReport {
  id: string;
  reason: ReportReason;
  note: string;
  studentName: string;
  createdAt: number;
}

/** A question with the open reports on it, for the admin. */
export interface ReportedQuestion {
  question: BankQuestion;
  reports: QuestionReport[];
  /** Taken out of drills because enough students reported it. */
  pulled: boolean;
}

/** The admin's private question writer; the key is never sent back. */
export interface WriterSettings {
  url: string;
  keyLast4: string | null;
  model: string;
  /** Longest reply, in tokens, including any thinking. Must fit the server's context length. */
  maxTokens: number;
}

export interface BankQuestion extends WorksheetQuestion {
  id: string;
  /** A short number to find it by, shown as Q-1042 (see questionCode). */
  number: number;
  subject: string;
  level: string;
  topic: string;
  difficulty: Difficulty;
  /** The model answer, with marking points; never sent to students before they answer. */
  answer: string;
  explanation: string;
  source: BankSource;
  uploadId: string;
  status: BankStatus;
  createdAt: number;
  /** For a question read from page images: the page it starts on (1 = first). */
  page?: number;
  /** The AI couldn't read all of it clearly, so check it against the page. */
  unclear?: boolean;
  /**
   * Written by the AI for a student's drill: live already (the student used
   * it), but waiting in the review queue until an admin checks it.
   */
  needsCheck?: boolean;
}

export interface QuestionUpload {
  id: string;
  fileName: string;
  subject: string;
  level: string;
  status: "ready" | "failed";
  /** How many questions the file gave. */
  found: number;
  /** Rows of a CSV or JSON file that couldn't be used, and why. */
  problems: string[];
  /** Questions from this file still waiting for review. */
  pending: number;
  /** Page images kept for checking questions read from a scan or photos; 0 for text files. */
  pages: number;
  createdAt: number;
}

/** Questions in the bank for one subject and level, by topic and difficulty, so gaps are easy to see. */
export interface BankCoverage {
  topic: string;
  easy: number;
  medium: number;
  hard: number;
}

/**
 * Questions in the bank that are the same question added more than once.
 * reason: "exact" the same words; "close" nearly the same words and the same
 * numbers; "ai" the private writer says they ask the same thing.
 */
export interface DuplicateGroup {
  /** The copy suggested to keep; the others are the extras. */
  keep: string;
  reason: "exact" | "close" | "ai";
  /** The copy to keep first. */
  questions: BankQuestion[];
}

export interface DuplicateScan {
  groups: DuplicateGroup[];
  /** Questions looked at. */
  scanned: number;
  /** Copies that would be removed, keeping one of each. */
  extras: number;
  /** Batches the private writer checked (0 without the AI). */
  aiChecked: number;
  problems: string[];
}

/* ---------- Practice (drills and test papers) ---------- */

/** A question as a student sees it before answering: no answer or explanation. */
export interface PracticeQuestion {
  id: string;
  type: QuestionType;
  text: string;
  options?: string[];
  parts?: string[];
  marks: number;
  topic: string;
  difficulty: Difficulty;
}

/** One marked answer, with the model answer revealed. */
export interface MarkedAnswer {
  questionId: string;
  /** What the student wrote; for MCQ, the option number counting from 0. */
  response: string;
  marksGot: number;
  marksMax: number;
  feedback: string;
  answer: string;
  explanation: string;
  /** Drills: points this answer earned. */
  points?: number;
}

export type PracticeKind = "drill" | "paper";

export interface PracticeSession {
  id: string;
  kind: PracticeKind;
  title: string;
  subject: string;
  level: string;
  paperId: string;
  questions: PracticeQuestion[];
  /** Answers saved so far on a paper, not yet marked. */
  responses: Record<string, string>;
  marked: MarkedAnswer[];
  /** Minutes allowed for a paper; 0 for no time limit. */
  durationMin: number;
  startedAt: number;
  finishedAt: number | null;
  score: number;
  maxScore: number;
  /** Points this session has paid out so far. */
  pointsEarned: number;
}

export interface SessionSummary {
  id: string;
  kind: PracticeKind;
  title: string;
  subject: string;
  startedAt: number;
  finishedAt: number | null;
  score: number;
  maxScore: number;
}

/** How well a student knows a topic: a 0–100 score that leans on recent answers; null if never practised. */
export interface TopicMastery {
  topic: string;
  score: number | null;
  attempts: number;
  lastSeen: number | null;
}

export interface PracticeOverview {
  subject: string;
  level: string;
  /** Every topic with questions in the bank or practised before, weakest first. */
  topics: TopicMastery[];
  /** The topics a "Practise these" drill covers. */
  weak: string[];
  recent: SessionSummary[];
  points: number;
  streak: Streak;
}

/** A published test paper, as listed for students. */
export interface StudentPaper {
  id: string;
  title: string;
  subject: string;
  level: string;
  durationMin: number;
  totalMarks: number;
  questionCount: number;
  /** Best finished score, or null if not sat yet. */
  best: number | null;
  /** A paper started and not yet handed in, to carry on with. */
  openSessionId: string | null;
  /** Points to unlock it; 0 means free. */
  unlockCost: number;
  /** True until the student unlocks a paper that costs points. */
  locked: boolean;
  /** How hard the paper is overall: L1 (easiest) to L3. */
  difficulty: Difficulty;
}

/* ---------- Points, shop and games ---------- */

export interface Streak {
  /** Days in a row with a finished drill or paper. */
  current: number;
  best: number;
  /** Whether today already counts. */
  today: boolean;
}

export interface PointEntry {
  delta: number;
  reason: string;
  label: string;
  at: number;
}

/** Equipped cosmetics, as their values: a colour, a frame style, a title and a badge name. */
export interface Cosmetics {
  accent?: string;
  frame?: string;
  title?: string;
  badge?: string;
}

export interface PointsSummary {
  balance: number;
  /** Admins: unlimited points, to playtest the shop and games. */
  unlimited?: boolean;
  earnedToday: number;
  dailyCap: number;
  streak: Streak;
  cosmetics: Cosmetics;
  history: PointEntry[];
}

export interface ShopEntry extends ShopItem {
  owned: boolean;
  equipped: boolean;
  /** When a boost or pass runs out; null for cosmetics and items not owned. */
  activeUntil: number | null;
}

export interface ShopState {
  balance: number;
  items: ShopEntry[];
  /** False on plans whose limits a boost can't raise (a trial's total). */
  aiBoostable?: boolean;
  /** Admins: unlimited points, to playtest the shop. */
  unlimited?: boolean;
  /** False on plans with no 5-hour limit (Plus, a trial), where a 5-hour reset clears nothing. */
  fiveHourResettable?: boolean;
}

export type GameId = "recall-rush" | "match-up" | "number-sprint" | "fact-or-fib" | "tip-the-scales";

/** One prompt in a game round, without its answer. */
export interface GamePrompt {
  id: string;
  prompt: string;
  /** Recall Rush: four choices to pick from; Fact or Fib and Tip the Scales: two. */
  choices?: string[];
  /** Fact or Fib: the meaning shown with the term, which may be a fib. */
  claim?: string;
}

export interface GameRound {
  id: string;
  game: GameId;
  /** Seconds allowed. */
  seconds: number;
  prompts: GamePrompt[];
  /** Match Up: the definitions, shuffled, to pair with the prompts. */
  matches?: Array<{ id: string; text: string }>;
  /** Where the questions came from, e.g. "your Biology flashcards". */
  source: string;
  startedAt: number;
}

export interface GameResult {
  score: number;
  correct: number;
  total: number;
  points: number;
  best: number;
  /** Why fewer points were given than earned, e.g. the daily cap. */
  note: string;
}

export interface GameInfo {
  id: GameId;
  name: string;
  description: string;
  best: number | null;
  plays: number;
}

export interface GamesState {
  games: GameInfo[];
  balance: number;
  playCost: number;
  passUntil: number | null;
  earnedToday: number;
  dailyCap: number;
  /** Admins: every round free and unlimited points, to playtest. */
  unlimited?: boolean;
}

export type RelaxGameId = "star-catcher" | "star-pairs" | "comet" | "teacup-tower" | "otter-dive" | "greenhouse" | "rooftop-courier" | "snail-siege" | "hilltop-banners";

/** Today's game time: relax games stop when it runs out, until tomorrow. */
export interface RelaxTime {
  limitSeconds: number;
  leftSeconds: number;
  /** Admins: no daily time limit, to playtest. */
  unlimited?: boolean;
}

export interface RelaxState extends RelaxTime {
  /** Minutes of extra break time bought for today, already in limitSeconds. */
  extraMinutes: number;
  games: Array<{ id: RelaxGameId; name: string; description: string; best: number | null }>;
}

/** A sitting of one relax game; its time is counted on the server while it beats. */
export interface RelaxPlay extends RelaxTime {
  id: string;
}

/* ---------- Test papers (admin) ---------- */

/** Share of easy, medium and hard questions in a section, as percentages. */
export interface DifficultyMix {
  easy: number;
  medium: number;
  hard: number;
}

export interface PaperSection {
  title: string;
  /** Topics to draw from; empty means any topic. */
  topics: string[];
  type: QuestionType | "any";
  count: number;
  mix: DifficultyMix;
  questionIds: string[];
}

/** Questions a section asked for that the bank didn't have. */
export interface Shortfall {
  section: number;
  difficulty: Difficulty;
  missing: number;
}

export type PaperStatus = "draft" | "published";

export interface Paper {
  id: string;
  title: string;
  subject: string;
  level: string;
  durationMin: number;
  /** Points a student spends to unlock it; 0 means free. */
  unlockCost: number;
  /** How hard the paper is overall: L1 (easiest) to L3. Plans without every paper get L1 only. */
  difficulty: Difficulty;
  status: PaperStatus;
  sections: PaperSection[];
  shortfalls: Shortfall[];
  questionCount: number;
  totalMarks: number;
  createdAt: number;
  updatedAt: number;
}

/** A paper with its questions (and answers), for the admin's editor. */
export interface PaperDetail extends Paper {
  questions: Record<string, BankQuestion>;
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

export interface PromoResult {
  ok: boolean;
  message: string;
}

/* ---------- Admin ---------- */

export interface PendingRequest {
  id: string;
  name: string;
  email: string;
  /** School level the student picked when signing up; empty for parents and chat members. */
  level: string;
  role: "student" | "parent" | "member";
  requestedOn: string;
  /** Reasons to look twice before approving, e.g. "Throwaway email domain". */
  flags: string[];
}

/** One line of the admin access log: a sign-in or a change made in the panel. */
export interface AdminLogEntry {
  id: number;
  /** The admin's email. */
  who: string;
  ip: string;
  /** "sign-in (…)" or the request, e.g. "PUT /admin/tiers". */
  action: string;
  at: string;
}

/** Someone who uses the AI: a student (from Study) or a chat member (from the Chat site). */
export interface Student {
  id: string;
  role: "student" | "member";
  name: string;
  email: string;
  planId: PlanId;
  level: string;
  status: "active" | "suspended";
  joinedOn: string;
  access: AccessInfo;
  /** The linked parent's email, or "" if none. */
  parentEmail: string;
  /** Whether they sign in with a code from an authenticator app too. */
  twoFactor: boolean;
  /** Unused limit resets they have, by kind. */
  resets: Record<ResetKind, number>;
}

export interface ParentAccount {
  id: string;
  name: string;
  email: string;
  status: "active" | "suspended";
  joinedOn: string;
  /** Names of linked children. */
  children: string[];
  /** Whether they sign in with a code from an authenticator app too. */
  twoFactor: boolean;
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

/**
 * shared goes first in Study (chat_shared on the Chat site); teaching (study
 * tools) or general (the Chat site) follows; then, in Study, the level_*
 * block for the student's stage; then the tier block; the
 * primary_* blocks add mode-specific rules for Primary 1–6. Worldbuilder
 * gets the world block only.
 */
export type PromptBlock =
  | "shared"
  | "teaching"
  | "general"
  | "chat_shared"
  | "world"
  | "level_primary"
  | "level_secondary"
  | "level_jc"
  | "lite"
  | "standard"
  | "pro"
  | "primary_study"
  | "primary_worksheets"
  | "primary_tutoring";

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
  /** Tokens weighted by the tier's usage multiplier. */
  units: number;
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
  units: number;
  cost: number;
}

export interface StudentUsageRow {
  id: string;
  name: string;
  plan: string;
  windows: UsageWindow[];
}

export interface ProductUsageRow {
  product: Product;
  name: string;
  messages: number;
  /** People who sent at least one message in the period. */
  people: number;
  units: number;
  cost: number;
}

export interface UsageSummary {
  period: UsagePeriod;
  messages: number;
  activeStudents: number;
  estimatedCost: number;
  atCap: number;
  byProduct: ProductUsageRow[];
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

/* ---------- the main website ---------- */

export type AnnouncementKind = "maintenance" | "launch";

/** The two notices the admin can put at the top of the main website. */
export type Announcements = Record<AnnouncementKind, Announcement>;

export interface Announcement {
  on: boolean;
  message: string;
}

/** An edit, with what the announcement said when it began, so it can't undo a newer change. */
export type AnnouncementEdits = Partial<Record<AnnouncementKind, Announcement & { was: Announcement }>>;

export interface WaitlistEntry {
  id: string;
  email: string;
  joinedAt: string;
}
