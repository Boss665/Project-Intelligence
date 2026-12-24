/**
 * App-wide settings. Replace the bracketed placeholders before launch.
 */
export const APP_NAME = "Nightfall Study";

/** The company behind every product, shown on the main website. */
export const COMPANY_NAME = "Nightfall Lightspeed AI";

/**
 * The main domain. Its home page (and www.) shows the product site in
 * src/app/site; each product lives on its own subdomain.
 */
export const MAIN_DOMAIN = "nightfall-lightspeedai.xyz";
export const MAIN_SITE_URL = `https://${MAIN_DOMAIN}`;
export const STUDY_URL = `https://app.${MAIN_DOMAIN}`;

/**
 * The Chat site: everyday AI chat on its own subdomain, served by this same
 * app (src/app/chat-app, see src/proxy.ts). Same accounts as Study.
 */
export const CHAT_NAME = "Nightfall Chat";
export const CHAT_URL = `https://chat.${MAIN_DOMAIN}`;

/**
 * Worldbuilder: worlds with a wiki, map and timeline, on its own subdomain
 * (src/app/world-app, see src/proxy.ts). Same accounts as Study.
 */
export const WORLD_NAME = "Nightfall Worldbuilder";
export const WORLD_URL = `https://worldbuilder.${MAIN_DOMAIN}`;

/** The admin panel for every product, on its own subdomain (see src/proxy.ts). */
export const ADMIN_URL = `https://home.${MAIN_DOMAIN}`;

/**
 * Cloudflare Turnstile site key for the sign-in and sign-up forms. It's public
 * (it's sent to every browser); the matching secret key is only on the server,
 * in TURNSTILE_SECRET_KEY (see DEPLOY.md).
 */
export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "0x4AAAAAAGFO0A7lzKFI9_FO";

/** Where students and parents can reach us, shown on the Contact page. */
export const SUPPORT_EMAIL = `support.study@${MAIN_DOMAIN}`;

/** Currency used for provider costs on the admin Usage screen. */
export const COST_CURRENCY = "US$";

/** Most syllabus documents one student can save. */
export const MAX_SYLLABUS_DOCS = 10;

/** Largest syllabus or notes file a student can upload, in MB. */
export const MAX_UPLOAD_MB = 20;

/** How much saved syllabus text is sent to the AI with each message, in characters. */
export const MAX_SYLLABUS_PROMPT_CHARS = 4000;

/** File types students can upload (study notes and syllabus documents). The server checks the same list. */
export const UPLOAD_FILE_TYPES = ".pdf,.docx,.txt";
/**
 * Files the admin can upload to the question bank: papers to read with the
 * AI (typed or scanned), photos of a paper's pages, or a CSV/JSON list.
 */
export const QUESTION_FILE_TYPES = ".pdf,.docx,.txt,.csv,.json,.png,.jpg,.jpeg,.webp";
/** Photo types, which are read as the pages of one paper. */
export const QUESTION_IMAGE_TYPES = ".png,.jpg,.jpeg,.webp";
/** Most pages (photos, or pages of a scanned PDF) read from one upload. */
export const MAX_SCAN_PAGES = 20;
/** The most questions one uploaded file can add. */
export const MAX_QUESTIONS_PER_UPLOAD = 500;

/** Minutes a day a student can spend on the relax games (Star Catcher and the rest), counted on the server. */
export const RELAX_MINUTES_PER_DAY = 15;

export const SUBJECTS = ["Mathematics", "Science", "English", "[Your subject]"];
/** Regions students can pick. Singapore only for now. */
export const REGIONS = ["Singapore"];

/**
 * School stages and their levels. Students pick a stage, then a level.
 * `short` is the label on the level buttons; the full name is what's saved
 * and what the AI sees.
 */
export const SCHOOL_STAGES = [
  {
    id: "primary",
    label: "Primary",
    levels: [1, 2, 3, 4, 5, 6].map((n) => ({ name: `Primary ${n}`, short: `P${n}` })),
  },
  {
    id: "secondary",
    label: "Secondary",
    // Sec 3, 4 and 5 are one level, O Levels: the years that lead to the exam.
    levels: [
      { name: "Secondary 1", short: "Sec 1" },
      { name: "Secondary 2", short: "Sec 2" },
      { name: "O Levels", short: "O Levels" },
    ],
  },
  {
    id: "jc",
    label: "JC",
    levels: [1, 2].map((n) => ({ name: `JC ${n}`, short: `JC ${n}` })),
  },
] as const;

export type SchoolStageId = (typeof SCHOOL_STAGES)[number]["id"];

/** Every level, in order: Primary 1 … JC 2. */
export const LEVELS: string[] = SCHOOL_STAGES.flatMap((stage) => stage.levels.map((level) => level.name));

/** The stage a level belongs to, e.g. "O Levels" → secondary; null if it isn't a known level. */
export function stageOfLevel(level: string): SchoolStageId | null {
  return SCHOOL_STAGES.find((stage) => stage.levels.some((l) => l.name === level))?.id ?? null;
}

/* ---------- test launch ---------- */

/**
 * The test launch. While it's on: only the Lite AI tier (Standard and Pro show
 * as "Coming soon"), no payments, new accounts by email request instead of the
 * sign-up form, and Study for Primary 1–6 only (Secondary and JC show as
 * "Coming soon"). The admin can still use every tier.
 *
 * On unless NEXT_PUBLIC_TEST_LAUNCH is "0". It's read when the app is built,
 * so to end the test launch, build with NEXT_PUBLIC_TEST_LAUNCH=0 (DEPLOY.md).
 */
export function testLaunch() {
  return process.env.NEXT_PUBLIC_TEST_LAUNCH !== "0";
}

/** Where people email to ask for an account during the test launch. */
export const ACCESS_EMAIL = `contact@${MAIN_DOMAIN}`;

/** AI tiers that are "Coming soon" right now. */
export function comingSoonTiers(): string[] {
  return testLaunch() ? ["standard", "pro"] : [];
}

/** School stages students can pick right now; the others show as "Coming soon". */
export function openStages(): SchoolStageId[] {
  return testLaunch() ? ["primary"] : SCHOOL_STAGES.map((s) => s.id);
}

/** Whether a student can pick this level right now. */
export function levelOpen(level: string) {
  const stage = stageOfLevel(level);
  return stage !== null && openStages().includes(stage);
}

/** Whether parents and chat members can pay for plans right now. */
export function paymentsOpen() {
  return !testLaunch();
}

/** Whether the sign-up form is open; during the test launch people email ACCESS_EMAIL instead. */
export function signupOpen() {
  return !testLaunch();
}

/**
 * Longest reply, in tokens, when the admin leaves a tier's "Longest reply"
 * blank. Always sent, because many providers otherwise cut replies off at a
 * small default of their own.
 */
export const DEFAULT_REPLY_TOKENS: Record<"lite" | "standard" | "pro", number> = { lite: 2000, standard: 4000, pro: 8000 };
