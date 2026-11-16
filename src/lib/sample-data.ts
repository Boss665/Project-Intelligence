/**
 * Sample data so every screen works before the backend exists.
 * Names, emails and numbers here are made up. Delete this file once
 * src/lib/api.ts talks to the real server.
 */
import type {
  CurrentUser,
  GatewaySettings,
  MyUsage,
  PendingRequest,
  Plan,
  PromoCode,
  PromptVersion,
  Project,
  Provider,
  SpendSettings,
  Student,
  StudySet,
  SyllabusDoc,
  TierSettings,
  TutoringSession,
  Worksheet,
} from "./types";
import { DEFAULT_PROMPTS } from "./prompts";


export interface SampleDb {
  me: CurrentUser;
  myUsage: MyUsage;
  tierSettings: TierSettings;
  plans: Plan[];
  studySets: StudySet[];
  worksheets: Worksheet[];
  sessions: TutoringSession[];
  syllabus: SyllabusDoc[];
  projects: Project[];
  pending: PendingRequest[];
  students: Student[];
  gateway: GatewaySettings;
  providers: Provider[];
  promptVersions: PromptVersion[];
  promoCodes: PromoCode[];
  spend: SpendSettings;
}

export function createSampleDb(): SampleDb {
  return {
    me: {
      id: "u1",
      name: "Sample Student",
      email: "student@example.com",
      planId: "basic",
      region: "Singapore",
      level: "Secondary 3",
    },
    myUsage: { used: 16, limit: 40 },
    tierSettings: {
      defaultTier: "standard",
      tiers: [
        {
          id: "lite",
          name: "Lite",
          blurb: "Short, fast answers",
          enabled: true,
          modelId: "",
          maxReplyTokens: "",
          inputPricePerM: "",
          outputPricePerM: "",
        },
        {
          id: "standard",
          name: "Standard",
          blurb: "Step-by-step help",
          enabled: true,
          modelId: "",
          maxReplyTokens: "",
          inputPricePerM: "",
          outputPricePerM: "",
        },
        {
          id: "pro",
          name: "Pro",
          blurb: "In-depth worked solutions",
          enabled: true,
          modelId: "",
          maxReplyTokens: "",
          inputPricePerM: "",
          outputPricePerM: "",
        },
      ],
    },
    plans: [
      { id: "basic", name: "Basic", price: "S$5", dailyMessages: 40, tiers: ["lite", "standard"] },
      { id: "pro", name: "Pro", price: "S$10", dailyMessages: 120, tiers: ["lite", "standard", "pro"] },
    ],
    studySets: [
      {
        id: "s1",
        title: "Cell structure",
        subject: "Science",
        kind: "flashcards",
        cards: [
          { front: "What does the cell membrane do?", back: "Controls what enters and leaves the cell." },
          { front: "Where is genetic material kept?", back: "In the nucleus." },
          { front: "What happens in the mitochondria?", back: "Respiration releases energy." },
        ],
      },
      {
        id: "s2",
        title: "Linear equations",
        subject: "Mathematics",
        kind: "quiz",
        cards: [
          { front: "Solve 3x + 5 = 20.", back: "x = 5" },
          { front: "Solve 2(x − 4) = 10.", back: "x = 9" },
        ],
      },
    ],
    worksheets: [
      {
        id: "w1",
        title: "Fractions practice",
        subject: "Mathematics",
        level: "Primary 5",
        topic: "Adding and subtracting fractions",
        answerKey: true,
        questions: [
          "Work out 1/3 + 1/4.",
          "Work out 5/6 − 1/2.",
          "Work out 2 1/5 + 3/10.",
          "A recipe needs 3/4 cup of flour. You have 1/3 cup. How much more do you need?",
          "Order from smallest to largest: 2/3, 3/5, 7/10.",
        ],
      },
    ],
    sessions: [
      {
        id: "t1",
        topic: "Simultaneous equations",
        subject: "Mathematics",
        help: "steps",
        step: 2,
        totalSteps: 4,
        messages: [
          { id: "t1m1", role: "user", text: "Solve x + y = 7 and x − y = 1." },
          {
            id: "t1m2",
            role: "assistant",
            text: "Sample tutor step 1: try adding the two equations together. What happens to y?",
          },
          { id: "t1m3", role: "user", text: "The y cancels and I get 2x = 8." },
          {
            id: "t1m4",
            role: "assistant",
            text: "Sample tutor step 2: good. Now what is x, and how can you use it to find y?",
          },
        ],
      },
    ],
    syllabus: [
      {
        id: "d1",
        name: "Mathematics syllabus.pdf",
        subject: "Mathematics",
        level: "Secondary 3",
        addedOn: "3 Nov 2026",
        sizeLabel: "1.2 MB",
      },
      {
        id: "d2",
        name: "Science syllabus.pdf",
        subject: "Science",
        level: "Secondary 3",
        addedOn: "5 Nov 2026",
        sizeLabel: "860 KB",
      },
    ],
    projects: [
      { id: "p1", name: "Science revision", chats: 4, updatedOn: "12 Nov 2026" },
      { id: "p2", name: "English essay ideas", chats: 2, updatedOn: "9 Nov 2026" },
    ],
    pending: [
      { id: "r1", name: "Sample Student A", email: "student.a@example.com", requestedOn: "14 Nov 2026" },
      { id: "r2", name: "Sample Student B", email: "student.b@example.com", requestedOn: "14 Nov 2026" },
      { id: "r3", name: "Sample Student C", email: "student.c@example.com", requestedOn: "15 Nov 2026" },
    ],
    students: [
      { id: "st1", name: "Sample Student", email: "student@example.com", planId: "basic", status: "active", joinedOn: "1 Nov 2026" },
      { id: "st2", name: "Sample Student D", email: "student.d@example.com", planId: "basic", status: "active", joinedOn: "2 Nov 2026" },
      { id: "st3", name: "Sample Student E", email: "student.e@example.com", planId: "basic", status: "suspended", joinedOn: "4 Nov 2026" },
      { id: "st4", name: "Sample Student F", email: "student.f@example.com", planId: "pro", status: "active", joinedOn: "6 Nov 2026" },
    ],
    gateway: { url: "", keyLast4: null, autoFailover: true },
    providers: [
      { id: "pv1", name: "[Private provider 1]", baseUrl: "", keyLast4: null, models: "", enabled: true, lastTest: null },
      { id: "pv2", name: "[Private provider 2]", baseUrl: "", keyLast4: null, models: "", enabled: true, lastTest: null },
      {
        id: "pv3",
        name: "OpenRouter",
        baseUrl: "https://openrouter.ai/api/v1",
        keyLast4: null,
        models: "",
        enabled: true,
        lastTest: null,
      },
    ],
    promptVersions: (["shared", "lite", "standard", "pro"] as const).map((block) => ({
      id: `v-${block}-1`,
      block,
      text: DEFAULT_PROMPTS[block],
      savedOn: "15 Nov 2026, 12:00",
      savedBy: "[Admin name]",
      current: true,
    })),
    promoCodes: [
      { id: "c1", code: "SAMPLE10", discountPercent: 10, usesAllowed: 50, used: 3, expires: "31 Dec 2026", active: true },
      { id: "c2", code: "PILOT50", discountPercent: 50, usesAllowed: 20, used: 20, expires: "30 Nov 2026", active: false },
    ],
    spend: { monthlyLimit: "", alertPercent: "80", blockAtLimit: true },
  };
}

/** Sample usage numbers per period, so the Usage screen has something to show. */
export const USAGE_SCALE = { today: 1, week: 6, month: 24 } as const;
