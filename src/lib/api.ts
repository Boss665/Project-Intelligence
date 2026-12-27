/**
 * The front end's only door to data.
 *
 * Every screen calls the functions in this file, and nothing else. Each one
 * calls the app's own server under /api (see src/server/routes.ts), which
 * checks who is signed in before answering.
 *
 * API keys never come back from the server: it stores them encrypted and
 * returns only their last 4 characters.
 */
import { DEFAULT_PROMPTS } from "./prompts";
import type {
  AdminLogEntry,
  AnnouncementEdits,
  Announcements,
  WaitlistEntry,
  QuestionTemplate,
  TemplateStatus,
  ReportReason,
  ReportedQuestion,
  WriterSettings,
  RefundOffer,
  Subscription,
  Difficulty,
  BankCoverage,
  BankQuestion,
  DuplicateScan,
  BankStatus,
  BillingSettings,
  ChatList,
  ChatMessage,
  CurrentUser,
  Effort,
  FamilyOverview,
  GatewaySettings,
  HelpLevel,
  MarkedAnswer,
  Mode,
  Paper,
  PaperDetail,
  PaperSection,
  PracticeOverview,
  PracticeSession,
  StudentPaper,
  GameResult,
  GameRound,
  GamesState,
  RelaxPlay,
  RelaxState,
  RelaxTime,
  PointsSummary,
  ShopState,
  MyUsage,
  ParentAccount,
  Payment,
  PendingRequest,
  Plan,
  PromoCode,
  PromoResult,
  PromptBlock,
  PromptVersion,
  Provider,
  QuestionUpload,
  ProviderDraft,
  QuestionMix,
  MyResets,
  ResetCode,
  ResetKind,
  SpendSettings,
  Student,
  StudentProfile,
  StudySet,
  SyllabusDoc,
  TierId,
  TierSettings,
  TutoringSession,
  UsagePeriod,
  UsageSummary,
  Worksheet,
} from "./types";
import type { ChapterText, Chapter, DictionaryWord, HelpAction, Story, StorySummary } from "./stories";
import type { CanonCheck, Category, EntryDraft, Era, World, WorldCard, WorldEntry, WorldInvite, WorldMessage, WorldPerson, WorldSummary } from "./worlds";
import type { MapShape } from "./world-map";
import { loginPath } from "./return-to";

/** Keys the screens use to cache each kind of data (see `useSWR`). */
export const keys = {
  me: "me",
  myUsage: "my-usage",
  myResets: "my-resets",
  myBilling: "my-billing",
  chats: "chats",
  tiers: "tiers",
  plans: "plans",
  studySets: "study-sets",
  worksheets: "worksheets",
  sessions: "tutoring-sessions",
  syllabus: "syllabus",
  pending: "admin/pending",
  students: "admin/students",
  gateway: "admin/gateway",
  providers: "admin/providers",
  promptVersions: "admin/prompt-versions",
  promoCodes: "admin/promo-codes",
  resetCodes: "admin/reset-codes",
  family: "family",
  parents: "admin/parents",
  payments: "admin/payments",
  billing: "admin/billing",
  spend: "admin/spend",
  usage: (period: UsagePeriod) => ["admin/usage", period] as const,
  accessLog: "admin/access-log",
  announcements: "admin/announcements",
  waitlist: "admin/waitlist",
  questionUploads: "admin/question-uploads",
  practice: (subject: string) => ["practice/overview", subject] as const,
  studentPapers: (subject: string) => ["practice/papers", subject] as const,
  practiceSession: (id: string) => ["practice/session", id] as const,
  points: "points",
  shop: "shop",
  games: "games",
  relax: "relax",
  worlds: "worlds",
  world: (id: string) => ["world", id] as const,
  worldPeople: (id: string) => ["world/people", id] as const,
  worldInvites: "world-invites",
  worldChat: (id: string) => ["world/chat", id] as const,
  stories: (world: string) => ["world/stories", world] as const,
  story: (world: string, id: string) => ["world/story", world, id] as const,
  chapter: (world: string, story: string, chapter: string) => ["world/chapter", world, story, chapter] as const,
  dictionary: "dictionary",
  worldCheck: (id: string, entryId = "") => ["world/check", id, entryId] as const,
  papers: "admin/papers",
  paper: (id: string) => ["admin/paper", id] as const,
  bank: (filter: BankFilter) => ["admin/questions", filter] as const,
  coverage: (subject: string, level: string) => ["admin/questions/coverage", subject, level] as const,
  questionReports: ["admin/questions/reports"] as const,
  questionWriter: "admin/question-writer",
  templates: (subject: string, level: string) => ["admin/questions/templates", subject, level] as const,
};

/** What the question bank screen filters by; empty means any. */
export interface BankFilter {
  subject?: string;
  level?: string;
  topic?: string;
  difficulty?: 1 | 2 | 3;
  status?: BankStatus;
  upload?: string;
  /** A question's ID (Q-1042) or words in it. */
  search?: string;
}

/* ---------- talking to the server ---------- */

/**
 * Loads a page from scratch. Used when who is signed in changes, so nothing
 * from the previous account stays on screen.
 */
export function go(path: string) {
  window.location.assign(path);
}

/** Sends people to the right page when the server says they can't be here. */
function redirectFor(status: number, code?: string) {
  if (typeof window === "undefined") return;
  const path = window.location.pathname;
  if (status === 401 && path !== "/login" && path !== "/signup") go(loginPath(path + window.location.search));
  if (status === 403 && (code === "waiting" || code === "suspended") && path !== "/pending") go("/pending");
  // Not on admin pages: on the admin host "/" leads back to /admin (the admin gate explains instead).
  if (status === 403 && code === "not-admin" && !path.startsWith("/admin")) go("/");
  if (status === 403 && code === "not-student" && path !== "/family") go("/family");
  if (status === 403 && code === "not-parent" && path === "/family") go("/");
}

/** Screens listen for this to show a message when a change fails (see ErrorToast). */
export const ERROR_EVENT = "app-error";

async function call<T>(method: string, path: string, data?: unknown, quiet = false): Promise<T> {
  const isForm = data instanceof FormData;
  const response = await fetch(`/api${path}`, {
    method,
    credentials: "same-origin",
    headers: data !== undefined && !isForm ? { "content-type": "application/json" } : undefined,
    body: data === undefined ? undefined : isForm ? data : JSON.stringify(data),
  });
  if (!response.ok) {
    const problem = (await response.json().catch(() => ({}))) as { error?: string; code?: string };
    redirectFor(response.status, problem.code);
    const message = problem.error ?? "Something went wrong. Please try again.";
    if (method !== "GET" && !quiet && response.status !== 401 && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(ERROR_EVENT, { detail: message }));
    }
    // The server's code (e.g. "backup-code") rides along for screens that need it.
    throw Object.assign(new Error(message), { code: problem.code });
  }
  return (await response.json()) as T;
}

/** What to tell someone when a call fails: the server's own message, or that it couldn't be reached. */
export function problemText(error: unknown) {
  return error instanceof Error && "code" in error ? error.message : "Couldn't reach the server. Check your connection and try again.";
}

const get = <T,>(path: string) => call<T>("GET", path);

/* ---------- signing in and out ---------- */

/** Which site a screen is on: Study (app.), the Chat site (chat.) or Worldbuilder (worldbuilder.). */
export type Site = "study" | "chat" | "world";

export interface SessionInfo {
  signedIn: boolean;
  role?: "student" | "admin" | "parent" | "member";
  status?: "waiting" | "active" | "suspended";
  name?: string;
}

export const getSession = () => get<SessionInfo>("/auth/session");

/** Signs in with a password (plus an app code once asked for it), or, for the admin, with the backup code alone. */
/** A right password on an account with an authenticator app: the code step comes next, with this ticket. */
export interface CodeStep {
  needsCode: true;
  ticket: string;
}
export const signIn = (input: { email: string; password?: string; totpCode?: string; backupCode?: string; turnstileToken: string }) =>
  call<SessionInfo | CodeStep>("POST", "/auth/login", input, true);
/** The code step of a sign-in: no password or robot check again, just the code. */
export const signInCode = (ticket: string, totpCode: string) => call<SessionInfo>("POST", "/auth/login/code", { ticket, totpCode }, true);

/** Emails a password-reset link. The answer is the same whether or not the address has an account. */
export const forgotPassword = (input: { email: string; turnstileToken: string; site?: Site }) => call<{ ok: true }>("POST", "/auth/forgot", input, true);
export const resetPassword = (input: { token: string; password: string }) => call<{ ok: true }>("POST", "/auth/reset", input, true);

export const signUp = (input: {
  name: string;
  email: string;
  password: string;
  level: string;
  /** "member" signs up on the Chat site. */
  accountType: "student" | "parent" | "member";
  turnstileToken: string;
}) =>
  call<SessionInfo>("POST", "/auth/signup", input, true);

/* ---------- two-step sign-in (errors are shown in the dialog) ---------- */

export const setupTwoFactor = (password: string) => call<{ secret: string; qrSvg: string }>("POST", "/me/2fa/setup", { password }, true);
export const enableTwoFactor = (code: string) => call<CurrentUser>("POST", "/me/2fa/enable", { code }, true);
export const disableTwoFactor = (password: string) => call<CurrentUser>("POST", "/me/2fa/disable", { password }, true);

/** Deletes the signed-in student's or parent's own account. Wrong passwords are shown in the form, not as a toast. */
export const deleteAccount = (password: string) => call<void>("POST", "/me/delete", { password }, true);

export async function signOut() {
  await call("POST", "/auth/logout").catch(() => undefined);
  go("/login");
}

/* ---------- parents ---------- */

export const getFamily = () => get<FamilyOverview>("/family");
export const addChild = (input: { name: string; email: string; password: string; level: string }) =>
  call<void>("POST", "/family/children", input, true);
export const linkChild = (code: string) => call<void>("POST", "/family/link", { code }, true);
/**
 * How a plan is paid: "subscription" renews by card through Stripe; "stripe"
 * is one period, online by PayNow or card; "paynow" is a transfer the admin confirms.
 */
export type PayMethod = "subscription" | "stripe" | "paynow";
/** A payment just started; checkoutUrl is the Stripe page to send the payer to (null for a PayNow transfer). */
export type StartedPayment = Payment & { checkoutUrl: string | null };

/** Starts paying for a child's plan. */
export const requestPayment = (childId: string, planId: string, method: PayMethod) =>
  call<StartedPayment>("POST", "/family/payments", { childId, planId, method });
export const cancelPayment = (id: string) => call<void>("DELETE", `/family/payments/${id}`);
/** Starts paying for a child's full limit reset; returns the Stripe page to send the parent to. */
export const buyChildReset = (childId: string) => call<StartedPayment>("POST", "/family/resets", { childId });

/* ---------- chat members: paying for themselves ---------- */

export interface MyBilling {
  payNowName: string;
  payNowNumber: string;
  note: string;
  paidDays: number;
  /** Whether paying online through Stripe is set up. */
  online: boolean;
  /** Whether the manual PayNow transfer is offered. */
  manualPayNow: boolean;
  /** A PayNow transfer the member has asked to make that an admin hasn't confirmed yet. */
  waiting: Payment | null;
  /** Recent payments and whether each can still be refunded. */
  refunds: RefundOffer[];
  /** The member's card subscription, if any. */
  subscriptions: Subscription[];
}

/** Turns automatic renewal off (the plan runs to the end of the paid period) or back on. */
export const setRenewal = (id: string, on: boolean) => call<Subscription[]>("PUT", `/subscriptions/${id}/renewal`, { on });
/** A Stripe page to change the card a subscription uses. */
export const cardPortalUrl = (id: string) => call<{ url: string }>("POST", `/subscriptions/${id}/card`);

export const getMyBilling = () => get<MyBilling>("/billing");
/** Starts a chat member paying for their own plan. */
export const payForSelf = (planId: string, method: PayMethod) => call<StartedPayment>("POST", "/billing/payments", { planId, method });
/** After coming back from Stripe Checkout: confirms the payment if Stripe shows it paid. */
/** Asks for a refund on a recent payment; returns the payer's recent payments again. */
export const requestRefund = (id: string, reason: string) => call<RefundOffer[]>("POST", `/payments/${id}/refund`, { reason });
export const checkPayment = (id: string) => call<{ status: string }>("POST", `/payments/${id}/check`, undefined, true);
export const cancelOwnPayment = (id: string) => call<void>("DELETE", `/billing/payments/${id}`);

/* ---------- student: account ---------- */

export const getMe = () => get<CurrentUser>("/me");
/** Saves the student's region and school level. */
export const saveRegionAndLevel = (input: { region: string; level: string }) =>
  call<CurrentUser>("PATCH", "/me", input);
/** Saves the student's name and profile (nickname, course, interests, goals, style). */
export const saveProfile = (input: { name: string; profile: StudentProfile }) => call<CurrentUser>("PATCH", "/me", input);
export const getMyUsage = () => get<MyUsage>("/me/usage");
export const getMyResets = () => get<MyResets>("/me/resets");
/** Uses one of the student's limit resets now. */
export const spendReset = (id: string) => call<MyResets>("POST", `/me/resets/${id}/use`, undefined, true);
export const redeemResetCode = (code: string) => call<MyResets & { message: string }>("POST", "/me/resets/redeem", { code }, true);
export const getTierSettings = () => get<TierSettings>("/tiers");
export const getPlans = () => get<Plan[]>("/plans");

/* ---------- Worldbuilder (errors are shown beside the work, not as a toast) ---------- */

type WorldBasics = Pick<WorldSummary, "name" | "genre" | "premise">;
export const listWorlds = () => get<WorldCard[]>("/worlds");
export const getWorld = (id: string) => get<World>(`/worlds/${id}`);
export const createWorld = (input: WorldBasics) => call<World>("POST", "/worlds", input, true);
export const editWorld = (id: string, input: WorldBasics) => call<World>("PATCH", `/worlds/${id}`, input, true);
export const deleteWorld = (id: string) => call<void>("DELETE", `/worlds/${id}`, undefined, true);
export const listPeople = (world: string) => get<WorldPerson[]>(`/worlds/${world}/people`);
/** Invites an email address; `emailed` says whether the email went out. */
export const invitePerson = (world: string, email: string) => call<{ people: WorldPerson[]; emailed: boolean }>("POST", `/worlds/${world}/people`, { email }, true);
/** Takes someone out of a world, takes back an invitation, or leaves it. */
export const removePerson = (world: string, person: string) => call<void>("DELETE", `/worlds/${world}/people/${person}`, undefined, true);
export const listInvites = () => get<WorldInvite[]>("/world-invites");
export const answerInvite = (id: string, answer: "join" | "decline") => call<{ worldId: string | null }>("POST", `/world-invites/${id}`, { answer }, true);
export const createEntry = (world: string, draft: EntryDraft) => call<WorldEntry>("POST", `/worlds/${world}/entries`, draft, true);
/** Saves a page; `updatedAt` is the version it was edited from. */
export const editEntry = (world: string, id: string, draft: Partial<EntryDraft> & { updatedAt: number }) =>
  call<WorldEntry>("PUT", `/worlds/${world}/entries/${id}`, draft, true);
export const deleteEntry = (world: string, id: string) => call<void>("DELETE", `/worlds/${world}/entries/${id}`, undefined, true);
export const saveMap = (world: string, map: MapShape[], rev: number) => call<Pick<World, "map" | "mapRev">>("PUT", `/worlds/${world}/map`, { map, rev }, true);
export const saveEras = (world: string, eras: Era[], rev: number) => call<Pick<World, "eras" | "erasRev">>("PUT", `/worlds/${world}/eras`, { eras, rev }, true);
export const getWorldChat = (world: string) => get<WorldMessage[]>(`/worlds/${world}/chat`);
export const clearWorldChat = (world: string) => call<void>("DELETE", `/worlds/${world}/chat`, undefined, true);
export const askWorld = (world: string, text: string) => call<WorldMessage[]>("POST", `/worlds/${world}/ask`, { text }, true);
export const checkWorld = (world: string, entryId?: string) => call<CanonCheck>("POST", `/worlds/${world}/check`, { entryId }, true);
type CategoryInput = Omit<Category, "id">;
export const createCategory = (world: string, input: CategoryInput) => call<Category>("POST", `/worlds/${world}/categories`, input, true);
export const editCategory = (world: string, id: string, input: CategoryInput) => call<Category>("PUT", `/worlds/${world}/categories/${id}`, input, true);
/** Deletes a category; its pages move to `moveTo`. */
export const deleteCategory = (world: string, id: string, moveTo: string) => call<void>("DELETE", `/worlds/${world}/categories/${id}`, { moveTo }, true);
export const listStories = (world: string) => get<StorySummary[]>(`/worlds/${world}/stories`);
export const getStory = (world: string, id: string) => get<Story>(`/worlds/${world}/stories/${id}`);
export const createStory = (world: string, title: string) => call<Story>("POST", `/worlds/${world}/stories`, { title }, true);
export const renameStory = (world: string, id: string, title: string) => call<Story>("PATCH", `/worlds/${world}/stories/${id}`, { title }, true);
export const deleteStory = (world: string, id: string) => call<void>("DELETE", `/worlds/${world}/stories/${id}`, undefined, true);
export const saveBoard = (world: string, id: string, board: Chapter[], rev: number) => call<Pick<Story, "board" | "boardRev">>("PUT", `/worlds/${world}/stories/${id}/board`, { board, rev }, true);
export const getChapter = (world: string, story: string, chapter: string) => get<ChapterText>(`/worlds/${world}/stories/${story}/chapters/${chapter}`);
export const saveChapter = (world: string, story: string, chapter: string, text: string, rev: number) =>
  call<{ rev: number; words: number }>("PUT", `/worlds/${world}/stories/${story}/chapters/${chapter}`, { text, rev }, true);
/** Asks Lightspeed about a chapter, as last saved. */
export const helpWrite = (world: string, story: string, chapter: string, input: { action: HelpAction; selection?: string; request?: string }) =>
  call<{ text: string }>("POST", `/worlds/${world}/stories/${story}/chapters/${chapter}/help`, input, true);
/** The person's own words, shared by all their worlds. */
export const listWords = () => get<DictionaryWord[]>("/dictionary");
export const addWord = (word: string, meaning = "") => call<DictionaryWord>("POST", "/dictionary", { word, meaning }, true);
export const editWord = (id: string, word: string, meaning: string) => call<DictionaryWord>("PUT", `/dictionary/${id}`, { word, meaning }, true);
export const deleteWord = (id: string) => call<void>("DELETE", `/dictionary/${id}`, undefined, true);
/** Adds one of the AI's suggestions to the world, optionally edited first, or dismisses it. `updatedAt` is the version of the page the person was shown. */
export const answerProposal = (world: string, id: string, answer: "add" | "dismiss", { entry, updatedAt }: { entry?: EntryDraft; updatedAt?: number }) =>
  call<WorldMessage[]>("POST", `/worlds/${world}/proposals/${id}`, { answer, entry, updatedAt }, true);

/* ---------- student: chat ---------- */

export interface SendMessageInput {
  mode: Mode;
  tier: TierId;
  effort: Effort;
  text: string;
  /** The conversation so far, kept on the server; leave out to start a new one. */
  chatId?: string;
}

/** Sends a message and returns the AI's reply. */
export const sendMessage = (input: SendMessageInput) => call<ChatMessage>("POST", "/chat", input, true);

/** The Chat site's saved conversations (kept 7 days) and how many the plan allows. */
export const listChats = () => get<ChatList>("/chats");
export const getChat = (id: string) => get<ChatMessage[]>(`/chats/${id}`);
export const deleteChat = (id: string) => call<void>("DELETE", `/chats/${id}`);

/* ---------- student: study sets ---------- */

export const listStudySets = () => get<StudySet[]>("/study-sets");

export function createStudySet(input: { notes: string; kind: StudySet["kind"]; file?: File }) {
  const form = new FormData();
  form.set("notes", input.notes);
  form.set("kind", input.kind);
  if (input.file) form.set("file", input.file);
  return call<StudySet>("POST", "/study-sets", form);
}

export const deleteStudySet = (id: string) => call<void>("DELETE", `/study-sets/${id}`);

/* ---------- student: practice ---------- */

export const practiceOverview = (subject: string) => get<PracticeOverview>(`/practice/overview${query({ subject })}`);
/** fresh: new questions written for the student (Standard AI, their usage); type "word": word problems only. */
export const startDrill = (subject: string, topics: string[], options: { fresh?: boolean; type?: "any" | "word" } = {}) =>
  call<PracticeSession>("POST", "/practice/drills", { subject, topics, ...options });
export const getPracticeSession = (id: string) => get<PracticeSession>(`/practice/sessions/${id}`);
export const answerDrill = (id: string, questionId: string, response: string) =>
  call<MarkedAnswer>("POST", `/practice/sessions/${id}/answer`, { questionId, response });
export const saveResponses = (id: string, responses: Record<string, string>) =>
  call<{ saved: number }>("PUT", `/practice/sessions/${id}/responses`, { responses }, true);
export const finishPractice = (id: string, responses?: Record<string, string>) =>
  call<PracticeSession>("POST", `/practice/sessions/${id}/finish`, responses ? { responses } : {});
/** Tells the admin a question has a problem. */
export const reportQuestion = (sessionId: string, input: { questionId: string; reason: ReportReason; note: string }) =>
  call<{ pulled: boolean }>("POST", `/practice/sessions/${sessionId}/report`, input);
export const listStudentPapers = (subject: string) => get<StudentPaper[]>(`/practice/papers${query({ subject })}`);
export const startPaper = (id: string) => call<PracticeSession>("POST", `/practice/papers/${id}/start`);
/** Where the browser downloads a paper's zip from. */
export const unlockPaper = (id: string) => call<StudentPaper>("POST", `/practice/papers/${id}/unlock`);

/* ---------- student: points, shop and games ---------- */

export const getPoints = () => get<PointsSummary>("/points");
export const getShop = () => get<ShopState>("/shop");
export const buyItem = (id: string) => call<ShopState>("POST", `/shop/${id}/buy`);
export const equipItem = (id: string, on: boolean) => call<ShopState>("POST", `/shop/${id}/equip`, { on });
export const getGames = () => get<GamesState>("/games");
export const startGame = (id: string) => call<GameRound>("POST", `/games/${id}/start`);
export const getRelax = () => get<RelaxState>("/relax");
export const startRelax = (id: string) => call<RelaxPlay>("POST", `/relax/${id}/start`);
/** Counts the time played since the last beat; send the score when the game ends. */
export const beatRelax = (playId: string, score?: number) => call<RelaxTime>("POST", `/relax/plays/${playId}/beat`, score === undefined ? {} : { score }, true);
export const finishGame = (roundId: string, answers: Record<string, string>) => call<GameResult>("POST", `/games/rounds/${roundId}/finish`, { answers });

export const paperZipUrl = (id: string, formats: string[]) => `/api/practice/papers/${id}/download${query({ formats: formats.join(",") })}`;

/** Downloads several papers as one zip, and saves it with the name the server gives. */
export async function downloadPapers(ids: string[], formats: string[]) {
  const response = await fetch("/api/practice/papers/download", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ids, formats }),
  });
  if (!response.ok) {
    const problem = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(problem.error ?? "Couldn't download those papers.");
  }
  const name = /filename\*=UTF-8''([^;]+)/.exec(response.headers.get("content-disposition") ?? "")?.[1];
  const link = document.createElement("a");
  link.href = URL.createObjectURL(await response.blob());
  link.download = name ? decodeURIComponent(name) : "Test papers.zip";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

/* ---------- student: worksheets ---------- */

export const listWorksheets = () => get<Worksheet[]>("/worksheets");

export const createWorksheet = (input: { subject: string; level: string; topic: string; count: number; answerKey: boolean; mix: QuestionMix }) =>
  call<Worksheet>("POST", "/worksheets", input);

export const deleteWorksheet = (id: string) => call<void>("DELETE", `/worksheets/${id}`);

/** Address that downloads a worksheet as a PDF or Word file. */
export const worksheetFileUrl = (id: string, format: "pdf" | "docx", withKey: boolean) =>
  `/api/worksheets/${encodeURIComponent(id)}/export?format=${format}${withKey ? "&key=1" : ""}`;

/* ---------- student: tutoring ---------- */

export const listSessions = () => get<TutoringSession[]>("/tutoring");

export const startSession = (input: { subject: string; help: HelpLevel; question: string }) =>
  call<TutoringSession>("POST", "/tutoring", input);

export const replyInSession = (id: string, text: string) => call<TutoringSession>("POST", `/tutoring/${id}/reply`, { text });

export const deleteSession = (id: string) => call<void>("DELETE", `/tutoring/${id}`);

/* ---------- student: syllabus ---------- */

export const listSyllabus = () => get<SyllabusDoc[]>("/syllabus");

export const removeSyllabusDoc = (id: string) => call<void>("DELETE", `/syllabus/${id}`);

/* ---------- student: plans ---------- */

export const applyPromoCode = (code: string) => call<PromoResult>("POST", "/promo", { code });

/* ---------- admin: question bank ---------- */

function query(params: object) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== "") search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : "";
}

export const listBankQuestions = (filter: BankFilter) => get<BankQuestion[]>(`/admin/questions${query(filter)}`);
export const bankCoverage = (subject: string, level: string) => get<BankCoverage[]>(`/admin/questions/coverage${query({ subject, level })}`);
export const addBankQuestion = (subject: string, level: string, question: Partial<BankQuestion>) =>
  call<BankQuestion>("POST", "/admin/questions", { subject, level, question });
export const editBankQuestion = (id: string, changes: Partial<BankQuestion>) => call<BankQuestion>("PATCH", `/admin/questions/${id}`, changes);
export const deleteBankQuestion = (id: string) => call<void>("DELETE", `/admin/questions/${id}`);
/** Sends an AI-written question back to the AI with what's wrong; returns its fix, not yet saved. */
export const reviseBankQuestion = (id: string, feedback: string) =>
  call<{ question: Pick<BankQuestion, "type" | "text" | "options" | "parts" | "marks" | "topic" | "difficulty" | "answer" | "explanation">; changes: string }>(
    "POST",
    `/admin/questions/${id}/revise`,
    { feedback }
  );
export const reviewBankQuestions = (action: "approve" | "reject", ids: string[]) =>
  call<{ changed?: number; removed?: number }>("POST", "/admin/questions/review", { action, ids });
export const generateBankQuestions = (input: { subject: string; level: string; topic: string; count: number; difficulty?: Difficulty }) =>
  call<{ added: number; modelledOn: number }>("POST", "/admin/questions/generate", input);
/** Finds questions added more than once; with useAI the private writer also checks for reworded copies. Removes nothing. */
export const findBankDuplicates = (input: { subject: string; level: string; topic?: string; useAI: boolean }) =>
  call<DuplicateScan>("POST", "/admin/questions/duplicates", input);
/** Removes each group's extra copies, keeping the one chosen. */
export const pruneBankDuplicates = (groups: Array<{ keep: string; remove: string[] }>) =>
  call<{ removed: number; approved: number }>("POST", "/admin/questions/prune", { groups });
export const listQuestionReports = () => get<ReportedQuestion[]>("/admin/question-reports");
export const resolveQuestionReports = (questionId: string, action: "fixed" | "dismissed") =>
  call<{ closed: number }>("POST", `/admin/question-reports/${questionId}`, { action });
export const listTemplates = (subject: string, level: string) => get<QuestionTemplate[]>(`/admin/templates${query({ subject, level })}`);
export const addTemplate = (subject: string, level: string, template: unknown) => call<QuestionTemplate>("POST", "/admin/templates", { subject, level, template });
export const editTemplate = (id: string, template: unknown) => call<QuestionTemplate>("PUT", `/admin/templates/${id}`, { template });
export const setTemplateStatus = (id: string, status: TemplateStatus) => call<{ status: TemplateStatus }>("POST", `/admin/templates/${id}/status`, { status });
export const deleteTemplate = (id: string) => call<void>("DELETE", `/admin/templates/${id}`);
export const writeTemplates = (input: { subject: string; level: string; topic: string; count: number; difficulty?: Difficulty; showExamples: boolean }) =>
  call<{ added: number; rejected: string[] }>("POST", "/admin/templates/write", input);
export const fillFromTemplates = (input: { subject: string; level: string; topic?: string; perTemplate: number; reword: boolean }) =>
  call<{ added: number; reworded: number }>("POST", "/admin/templates/fill", input);
export const getQuestionWriter = () => get<WriterSettings>("/admin/question-writer");
export const saveQuestionWriter = (input: { url: string; model: string; maxTokens?: number; newKey?: string; clearKey?: boolean }) =>
  call<WriterSettings>("PUT", "/admin/question-writer", input);
export async function testQuestionWriter(input: { url: string; newKey?: string }) {
  try {
    return (await call<{ note: string }>("POST", "/admin/question-writer/test", input, true)).note;
  } catch (error) {
    return error instanceof Error ? error.message : "Couldn't run the test";
  }
}
export const listQuestionUploads = () => get<QuestionUpload[]>("/admin/question-uploads");
export const undoQuestionUpload = (id: string) => call<{ removed: number; kept: number }>("DELETE", `/admin/question-uploads/${id}`);
/** Deletes an uploaded file. "all" also removes every question read from it; otherwise approved ones stay. */
export const deleteQuestionUpload = (id: string, questions: "all" | "unapproved") =>
  call<{ removed: number; kept: number }>("DELETE", `/admin/question-uploads/${id}/file?questions=${questions}`);
/** Where the browser downloads the question bank CSV template from. */
export const QUESTION_TEMPLATE_URL = "/api/admin/question-template.csv";

/** Where an uploaded paper's page image is shown from. */
export const questionPageUrl = (uploadId: string, page: number) => `/api/admin/question-uploads/${uploadId}/pages/${page}`;

/** One file, or several photos of a paper's pages in order. */
export function uploadQuestions(input: { files: File[]; subject: string; level: string }) {
  const form = new FormData();
  for (const file of input.files) form.append("file", file);
  form.set("subject", input.subject);
  form.set("level", input.level);
  return call<QuestionUpload>("POST", "/admin/question-uploads", form);
}

/* ---------- admin: test papers ---------- */

export const listPapers = () => get<Paper[]>("/admin/papers");
export const getPaper = (id: string) => get<PaperDetail>(`/admin/papers/${id}`);
export const createPaper = (input: { title: string; subject: string; level: string; durationMin: number; difficulty: Difficulty; sections: Array<Partial<PaperSection>> }) =>
  call<PaperDetail>("POST", "/admin/papers", input);
export const editPaper = (id: string, changes: Partial<Pick<Paper, "title" | "durationMin" | "unlockCost" | "difficulty" | "status" | "sections">>) =>
  call<PaperDetail>("PATCH", `/admin/papers/${id}`, changes);
export const swapPaperQuestion = (id: string, questionId: string) => call<PaperDetail>("POST", `/admin/papers/${id}/swap`, { questionId });
export const fillPaperWithAI = (id: string) => call<PaperDetail>("POST", `/admin/papers/${id}/fill-ai`);
export const duplicatePaper = (id: string) => call<PaperDetail>("POST", `/admin/papers/${id}/duplicate`);
export const deletePaper = (id: string) => call<void>("DELETE", `/admin/papers/${id}`);
/** Where the browser downloads a paper's zip from (the admin's copy has the answers). */
export const adminPaperZipUrl = (id: string, formats: string[]) => `/api/admin/papers/${id}/download${query({ formats: formats.join(",") })}`;

/* ---------- admin: users ---------- */

export const listPending = () => get<PendingRequest[]>("/admin/pending");
export const getAccessLog = () => get<AdminLogEntry[]>("/admin/access-log");
export const approveRequest = (id: string) => call<void>("POST", `/admin/pending/${id}/approve`);
export const addAccount = (input: { name: string; email: string; password: string; accountType: "student" | "parent" | "member"; level: string }) =>
  call<{ ok: true }>("POST", "/admin/accounts", input);
export const declineRequest = (id: string) => call<void>("POST", `/admin/pending/${id}/decline`);
export const listStudents = () => get<Student[]>("/admin/students");

export const updateStudent = (id: string, changes: Partial<Pick<Student, "planId" | "status">> & { addDays?: number; twoFactor?: false }) =>
  call<void>("PATCH", `/admin/students/${id}`, changes);

export const listParents = () => get<ParentAccount[]>("/admin/parents");

export const listAdminPayments = () => get<{ waiting: Payment[]; recent: Payment[]; refunds: Payment[] }>("/admin/payments");
/** "refund": through Stripe; "manual": the admin paid it back themselves; "decline": turned down. */
export const decideRefund = (id: string, action: "refund" | "manual" | "decline", note = "") =>
  call<unknown>("POST", `/admin/payments/${id}/refund`, { action, note });
export const confirmPayment = (id: string) => call<void>("POST", `/admin/payments/${id}/confirm`);
export const rejectPayment = (id: string) => call<void>("POST", `/admin/payments/${id}/reject`);
export const getBillingSettings = () => get<BillingSettings>("/admin/billing");
export const saveBillingSettings = (settings: BillingSettings) => call<BillingSettings>("PUT", "/admin/billing", settings);

export const removeStudent = (id: string) => call<void>("DELETE", `/admin/students/${id}`);

/** The admin adds a syllabus document a student emailed in. Errors are shown in the dialog. */
export function addStudentSyllabus(studentId: string, input: { file: File; subject: string; level: string }) {
  const form = new FormData();
  form.set("file", input.file);
  form.set("subject", input.subject);
  form.set("level", input.level);
  return call<SyllabusDoc>("POST", `/admin/students/${studentId}/syllabus`, form, true);
}

/* ---------- admin: gateway and providers ---------- */

export const getGateway = () => get<GatewaySettings>("/admin/gateway");

export const saveGateway = (input: { url: string; autoFailover: boolean; newKey?: string }) =>
  call<GatewaySettings>("PUT", "/admin/gateway", input);

/**
 * Checks that an address answers with its key. Uses the key just typed
 * (`newKey`), or the saved one if nothing was typed.
 */
export async function testConnection(target: { kind: "gateway" | "provider"; url: string; id?: string; newKey?: string }) {
  try {
    return (await call<{ note: string }>("POST", "/admin/test", target, true)).note;
  } catch (error) {
    return error instanceof Error ? error.message : "Couldn't run the test";
  }
}

export const listProviders = () => get<Provider[]>("/admin/providers");
export const saveProviders = (drafts: ProviderDraft[]) => call<Provider[]>("PUT", "/admin/providers", { providers: drafts });

/* ---------- admin: AI tiers ---------- */

export const saveTierSettings = (settings: TierSettings) => call<TierSettings>("PUT", "/admin/tiers", settings);

/* ---------- admin: system prompts ---------- */

export const listPromptVersions = () => get<PromptVersion[]>("/admin/prompts");

export const savePromptVersion = (block: PromptBlock, text: string) =>
  call<PromptVersion>("POST", "/admin/prompts", { block, text });

export const restorePromptVersion = (id: string) => call<PromptVersion>("POST", `/admin/prompts/${id}/restore`);
/** Removes one old version (not the one in use). */
export const deletePromptVersion = (id: string) => call<void>("DELETE", `/admin/prompts/${id}`);
/** Removes every old version of a prompt; the one in use stays. */
export const clearPromptHistory = (block: PromptBlock) => call<{ removed: number }>("DELETE", `/admin/prompts?block=${block}`);

/** The text the app ships with, for a "reset to default" button. */
export function defaultPromptText(block: PromptBlock) {
  return DEFAULT_PROMPTS[block];
}

/* ---------- admin: plans and promo codes ---------- */

export const savePlans = (plans: Plan[]) => call<Plan[]>("PUT", "/admin/plans", { plans });
export const listResetCodes = () => get<ResetCode[]>("/admin/reset-codes");
export const addResetCode = (input: { code: string; kind: ResetKind; usesAllowed: number; note: string }) =>
  call<ResetCode>("POST", "/admin/reset-codes", input);
export const setResetCodeActive = (id: string, active: boolean) => call<void>("PATCH", `/admin/reset-codes/${id}`, { active });
export const deleteResetCode = (id: string) => call<void>("DELETE", `/admin/reset-codes/${id}`);
export const giveResets = (studentId: string, kind: ResetKind, count: number) =>
  call<{ ok: true }>("POST", `/admin/students/${studentId}/resets`, { kind, count });

export const listPromoCodes = () => get<PromoCode[]>("/admin/promo-codes");

export const addPromoCode = (input: Omit<PromoCode, "id" | "used" | "active">) =>
  call<PromoCode>("POST", "/admin/promo-codes", input);

export const setPromoActive = (id: string, active: boolean) => call<void>("PATCH", `/admin/promo-codes/${id}`, { active });
export const deletePromoCode = (id: string) => call<void>("DELETE", `/admin/promo-codes/${id}`);

/* ---------- admin: usage ---------- */

export const getUsage = (period: UsagePeriod) => get<UsageSummary>(`/admin/usage?period=${period}`);
export const getSpendSettings = () => get<SpendSettings>("/admin/spend");
export const saveSpendSettings = (settings: SpendSettings) => call<SpendSettings>("PUT", "/admin/spend", settings);

/* ---------- the main website ---------- */

export const joinWaitlist = (input: { email: string; turnstileToken: string }) => call<{ ok: true }>("POST", "/waitlist", input, true);
export const getAnnouncements = () => get<Announcements>("/admin/announcements");
export const saveAnnouncements = (edits: AnnouncementEdits) => call<Announcements>("PUT", "/admin/announcements", edits, true);
export const getWaitlist = () => get<WaitlistEntry[]>("/admin/waitlist");
export const removeFromWaitlist = (id: string) => call<{ ok: true }>("DELETE", `/admin/waitlist/${id}`, undefined, true);
