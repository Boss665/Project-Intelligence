/**
 * Everything between "a student asked something" and "the AI answered":
 * the access, tier and limit checks (see ./limits.ts), the system prompt, the call to the
 * gateway (or a provider), and the usage record.
 */
import { DEFAULT_REPLY_TOKENS, MAX_SYLLABUS_PROMPT_CHARS, comingSoonTiers } from "@/lib/config";
import { PEAK_HOURS, multiplierOf, peakMultiplierOf } from "@/lib/limits";
import { replyCost } from "@/lib/pricing";
import { CONTRIBUTOR_PLAN, planIncludes, productName, productOfMode } from "@/lib/products";
import { buildSystemPrompt, levelBlockFor, stageBlockFor } from "@/lib/prompts";
import type { ChatMessage, Effort, Mode, Plan, PromptBlock, SpendSettings, Tier, TierId, TierSettings } from "@/lib/types";
import { HttpError, readProfile, type UserRow } from "./auth";
import { checkAccess } from "./billing";
import { decrypt } from "./crypto";
import { db, getSetting, type StoredGateway, type StoredWriter } from "./db";
import { checkLimits } from "./limits";
import { isPeakHour, startOf } from "./time";

export function planOf(user: UserRow): Plan {
  const plans = getSetting<Plan[]>("plans");
  // Admins are always on Contributor, with every tier and tool, so they can test before students do.
  const id = user.role === "admin" ? CONTRIBUTOR_PLAN : user.plan_id;
  const plan = plans.find((p) => p.id === id) ?? plans.find((p) => p.id === "studylite") ?? plans[0];
  return user.role === "admin" ? { ...plan, tiers: ["lite", "standard", "pro"], tutoring: true } : plan;
}

function monthCost() {
  const row = db()
    .prepare("SELECT COALESCE(SUM(cost), 0) AS c FROM usage WHERE created_at >= ?")
    .get(startOf("month")) as { c: number };
  return row.c;
}

/* ---------- where requests can be sent ---------- */

export interface Endpoint {
  name: string;
  baseUrl: string;
  key: string;
}

/** Adds /v1 when an address is given without it, as most gateways expect. */
export function apiBase(url: string) {
  const trimmed = url.trim().replace(/\/+$/, "");
  return /\/v\d+$/.test(trimmed) ? trimmed : `${trimmed}/v1`;
}

/** The gateway first, then each switched-on provider that has a key, in list order. */
export function endpoints(): Endpoint[] {
  const list: Endpoint[] = [];
  const gateway = getSetting<StoredGateway>("gateway");
  if (gateway.url && gateway.keyEnc) list.push({ name: "Gateway", baseUrl: apiBase(gateway.url), key: decrypt(gateway.keyEnc) });
  const rows = db()
    .prepare("SELECT name, base_url, key_enc FROM providers WHERE enabled = 1 AND key_enc IS NOT NULL AND base_url != '' ORDER BY position")
    .all() as Array<{ name: string; base_url: string; key_enc: string }>;
  for (const row of rows) list.push({ name: row.name || "Provider", baseUrl: apiBase(row.base_url), key: decrypt(row.key_enc) });
  return gateway.autoFailover ? list : list.slice(0, 1);
}

type WirePart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

interface WireMessage {
  role: "system" | "user" | "assistant";
  content: string | WirePart[];
}

/** Rough tokens an image costs, for estimating usage when a provider doesn't report it. */
const IMAGE_TOKEN_ESTIMATE = 1500;

/** A message's size in estimated tokens (about 4 characters a token). */
function tokenEstimate(m: WireMessage) {
  if (typeof m.content === "string") return m.content.length / 4;
  return m.content.reduce((n, part) => n + (part.type === "text" ? part.text.length / 4 : IMAGE_TOKEN_ESTIMATE), 0);
}

interface Completion {
  text: string;
  tokensIn: number;
  tokensOut: number;
}

/** Token counts as gateways report them: OpenAI-style, Anthropic-style or DeepSeek-style. */
export interface ReportedUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  input_tokens?: number;
  output_tokens?: number;
  prompt_tokens_details?: { cached_tokens?: number };
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
  prompt_cache_hit_tokens?: number;
  prompt_cache_miss_tokens?: number;
}

/**
 * Every token counts: input (cached or not) and output. OpenAI-style and
 * DeepSeek-style prompt_tokens already include cached tokens; Anthropic-style
 * input_tokens leave out cache reads and writes, so they are added. If a
 * provider's total is higher still (usually reasoning left out of the
 * completion count), the difference counts as output.
 */
export function countTokens(usage: ReportedUsage | undefined) {
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
  if (!usage) return { tokensIn: 0, tokensOut: 0 };
  const tokensOut = n(usage.completion_tokens) || n(usage.output_tokens);
  let tokensIn: number;
  if (usage.prompt_tokens !== undefined) {
    const cached = n(usage.prompt_tokens_details?.cached_tokens) || n(usage.prompt_cache_hit_tokens);
    const parts = cached + n(usage.prompt_cache_miss_tokens);
    // Some gateways report prompt_tokens without the cached part.
    tokensIn = n(usage.prompt_tokens) >= parts ? n(usage.prompt_tokens) : n(usage.prompt_tokens) + cached;
  } else {
    tokensIn = n(usage.input_tokens) + n(usage.cache_read_input_tokens) + n(usage.cache_creation_input_tokens);
  }
  return { tokensIn, tokensOut: tokensOut + Math.max(0, n(usage.total_tokens) - tokensIn - tokensOut) };
}

async function complete(endpoint: Endpoint, model: string, messages: WireMessage[], maxTokens?: number, timeoutMs = 120_000): Promise<Completion> {
  const response = await fetch(`${endpoint.baseUrl}/chat/completions`, {
    method: "POST",
    // A model on your own machine often has no key.
    headers: { "content-type": "application/json", ...(endpoint.key ? { authorization: `Bearer ${endpoint.key}` } : {}) },
    body: JSON.stringify({ model, messages, ...(maxTokens ? { max_tokens: maxTokens } : {}) }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 300);
    throw new Error(`HTTP ${response.status} ${detail}`);
  }
  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
    usage?: ReportedUsage;
  };
  const content = data.choices?.[0]?.message?.content;
  const text = (Array.isArray(content) ? content.map((part) => part.text ?? "").join("") : (content ?? "")).trim();
  if (!text) throw new Error("Empty reply");
  return { text, ...countTokens(data.usage) };
}

/** A quick check that an address and key work, for the admin "Test" buttons. */
export async function testEndpoint(baseUrl: string, key: string) {
  const response = await fetch(`${apiBase(baseUrl)}/models`, {
    headers: key ? { authorization: `Bearer ${key}` } : {},
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? "the key was refused" : `it answered with error ${response.status}`);
}

/* ---------- the system prompt ---------- */

function currentPrompt(block: PromptBlock) {
  const row = db()
    .prepare("SELECT text FROM prompt_versions WHERE block = ? AND current = 1 ORDER BY saved_at DESC LIMIT 1")
    .get(block) as { text: string } | undefined;
  return row?.text ?? "";
}

/** The student's saved syllabus text: for this subject, preferring their level; or all of it in open chat. */
function syllabusText(userId: string, subject?: string, level?: string) {
  const rows = db()
    .prepare("SELECT name, subject, level, text FROM syllabus_docs WHERE user_id = ? AND text != '' ORDER BY created_at DESC")
    .all(userId) as Array<{ name: string; subject: string; level: string; text: string }>;
  let docs = subject ? rows.filter((r) => r.subject === subject) : rows;
  if (level && docs.some((d) => d.level === level)) docs = docs.filter((d) => d.level === level);
  if (docs.length === 0) return undefined;
  const share = Math.floor(MAX_SYLLABUS_PROMPT_CHARS / docs.length);
  return docs.map((d) => `[${d.name} · ${d.subject} · ${d.level}]\n${d.text.slice(0, share)}`).join("\n\n");
}

/** The full system prompt for one request, built by the same function as the admin preview. */
function systemPrompt(user: UserRow, tier: TierId, input: GenerateInput) {
  const level = input.level || user.level || "Not set";
  const blocks: Partial<Record<PromptBlock, string>> = {};
  const stageBlock = stageBlockFor(input.mode, level);
  const levelBlock = levelBlockFor(input.mode, level);
  const chatSite = input.mode === "general";
  const blockList: PromptBlock[] = input.mode === "world" ? ["world"] : [chatSite ? "chat_shared" : "shared", chatSite ? "general" : "teaching", ...(levelBlock ? [levelBlock] : []), tier, ...(stageBlock ? [stageBlock] : [])];
  for (const block of blockList) {
    const text = currentPrompt(block);
    if (text.trim()) blocks[block] = text;
  }
  return buildSystemPrompt(
    {
      tier,
      mode: input.mode,
      subject: input.subject,
      level,
      effort: input.effort,
      syllabusText: input.mode === "general" || input.mode === "world" ? undefined : syllabusText(user.id, input.subject, level),
      instructions: input.instructions,
      profile: readProfile(user),
    },
    blocks
  );
}

/* ---------- one AI reply, start to finish ---------- */

/** Most earlier messages sent back to the AI with each request, to keep prompts small. */
const MAX_HISTORY = 20;

/**
 * Most characters of conversation one request sends (about 10k tokens). The
 * newest messages are kept. Limits are checked before a request and counted
 * after it, so this bounds how far one request can run past them.
 */
export const MAX_INPUT_CHARS = 40_000;

/**
 * Accounts with an AI request running. One at a time each, so a burst of
 * parallel requests can't all pass the limit check before any is counted.
 * shortcut: per process, like the rate limits; fine for one container.
 */
const running = new Set<string>();

function recentMessages(messages: GenerateInput["messages"]): WireMessage[] {
  let room = MAX_INPUT_CHARS;
  const kept: WireMessage[] = [];
  for (const m of messages.slice(-MAX_HISTORY).reverse()) {
    if (room <= 0) break;
    kept.unshift({ role: m.role, content: m.text.slice(-room) });
    room -= m.text.length;
  }
  return kept;
}

export interface GenerateInput {
  mode: Mode;
  /** Leave out to use the default tier (or the best one the plan allows). Worldbuilder is always on Standard. */
  tier?: TierId;
  effort?: Effort;
  subject?: string;
  level?: string;
  /** Extra instructions for this request, such as the output format. */
  instructions?: string;
  messages: Array<Pick<ChatMessage, "role" | "text">>;
  /**
   * Pictures sent with the last message, such as pages of a scanned paper.
   * They go to the vision model set on the AI tiers page.
   */
  images?: Array<{ type: string; bytes: Uint8Array }>;
  /** Longest reply, in tokens, instead of the tier's; for replies that must hold a whole list, like a paper's questions. */
  maxReplyTokens?: number;
  /**
   * Marking practice answers: always on the Standard tier (whatever the plan
   * includes), and counted on the weekly limit and a trial's total only.
   */
  marking?: boolean;
}

/** The model that reads images: the admin's choice, else the Pro tier's model, else this tier's. */
function visionModel(tier: Tier) {
  const settings = getSetting<TierSettings>("tiers");
  const pro = settings.tiers.find((t) => t.id === "pro");
  return (settings.visionModelId || pro?.modelId || tier.modelId).trim();
}

/** Puts the images on the last user message, in the parts format OpenAI-compatible APIs take. */
function withImages(messages: WireMessage[], images: NonNullable<GenerateInput["images"]>) {
  const last = messages.findLastIndex((m) => m.role === "user");
  if (last < 0) return messages;
  const text = typeof messages[last].content === "string" ? messages[last].content : "";
  const parts: WirePart[] = [
    ...(text ? [{ type: "text" as const, text }] : []),
    ...images.map((image) => ({
      type: "image_url" as const,
      image_url: { url: `data:${image.type};base64,${Buffer.from(image.bytes).toString("base64")}` },
    })),
  ];
  return messages.map((m, i) => (i === last ? { ...m, content: parts } : m));
}

function pickTier(user: UserRow, wanted?: TierId): Tier {
  const settings = getSetting<TierSettings>("tiers");
  const plan = planOf(user);
  // Tiers that are "Coming soon" (the test launch) are for the admin only.
  const soon = user.role === "admin" ? [] : comingSoonTiers();
  const usable = settings.tiers.filter((t) => t.enabled && plan.tiers.includes(t.id) && !soon.includes(t.id));
  if (wanted) {
    const tier = settings.tiers.find((t) => t.id === wanted);
    if (!tier || !tier.enabled) throw new HttpError(400, "That AI mode is switched off right now. Pick another one.");
    if (soon.includes(tier.id)) throw new HttpError(403, `${tier.name} is coming soon. Use ${usable[0]?.name ?? "another model"} for now.`, "tier-coming-soon");
    if (!plan.tiers.includes(tier.id)) throw new HttpError(403, `Your plan doesn't include ${tier.name}. You can switch plans on the Plans page.`);
    return tier;
  }
  const tier = usable.find((t) => t.id === settings.defaultTier) ?? usable[0];
  if (!tier) throw new HttpError(403, "Your plan has no AI modes switched on yet. Ask your admin.");
  return tier;
}

/**
 * The tier asked for if this person can use it (on their plan, switched on,
 * with a model), or undefined, which means their default tier.
 */
export function usableTier(user: UserRow, wanted: TierId): TierId | undefined {
  try {
    const tier = pickTier(user, wanted);
    return tier.modelId.trim() ? tier.id : undefined;
  } catch {
    return undefined;
  }
}

export async function generate(user: UserRow, input: GenerateInput): Promise<string> {
  if (running.has(user.id)) throw new HttpError(429, "Wait for your last answer to finish, then try again.", "busy");
  running.add(user.id);
  try {
    return await answer(user, input);
  } finally {
    running.delete(user.id);
  }
}

/** Throws a friendly 403 if the person's plan doesn't cover this mode's product (Study, Chat or Worldbuilder). */
export function checkProduct(user: UserRow, mode: Mode) {
  const product = productOfMode(mode);
  if (user.role === "admin" || planIncludes(planOf(user), product)) return;
  if (product === "world") throw new HttpError(403, "Worldbuilder is in private testing, so your account can't open it yet.", "no-product");
  const where = product === "chat" ? "the Chat site" : "Nightfall Study";
  throw new HttpError(403, `Your plan doesn't include ${productName(product)}. Choose a plan that covers ${where} on the Plans page.`, "no-product");
}

/**
 * The tier for work that's always on Standard, whatever the plan includes:
 * marking practice answers, and Lightspeed in Worldbuilder. The person's own
 * tier if Standard is off or has no model.
 */
function standardTier(user: UserRow): Tier {
  const standard = getSetting<TierSettings>("tiers").tiers.find((t) => t.id === "standard");
  return standard?.enabled && standard.modelId.trim() ? standard : pickTier(user);
}

async function answer(user: UserRow, input: GenerateInput): Promise<string> {
  checkAccess(user);
  checkProduct(user, input.mode);
  const tier = input.marking || input.mode === "world" ? standardTier(user) : pickTier(user, input.tier);
  if (!tier.modelId.trim()) throw new HttpError(503, `${tier.name} isn't set up yet. Ask your admin to choose its model.`);

  // Admins aren't held to a plan's 5-hour, daily or weekly limits (reading uploads, generating, testing).
  // The app's monthly spend cap below still applies to everyone.
  if (user.role !== "admin") checkLimits(user.id, planOf(user), { marking: input.marking });
  const spend = getSetting<SpendSettings>("spend");
  const monthlyLimit = Number(spend.monthlyLimit);
  if (spend.blockAtLimit && monthlyLimit > 0 && monthCost() >= monthlyLimit) {
    throw new HttpError(503, "The app has reached its limit for this month. Please try again later or tell your admin.");
  }

  const chain = endpoints();
  if (chain.length === 0) throw new HttpError(503, "The AI isn't connected yet. Ask your admin to add a gateway or provider key.");

  const images = input.images?.length ? input.images : null;
  const model = images ? visionModel(tier) : tier.modelId.trim();
  const plain: WireMessage[] = [
    { role: "system", content: systemPrompt(user, tier.id, input) },
    ...recentMessages(input.messages),
  ];
  const messages = images ? withImages(plain, images) : plain;
  const tierTokens = Number.parseInt(tier.maxReplyTokens, 10);
  const maxTokens = input.maxReplyTokens ?? (tierTokens > 0 ? tierTokens : DEFAULT_REPLY_TOKENS[tier.id]);
  const marking = input.marking ? 1 : 0;
  const record = db().prepare(
    "INSERT INTO usage (user_id, mode, tier, model, provider, tokens_in, tokens_out, cost, units, ok, created_at, marking) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  );
  const multiplier = multiplierOf(tier.usageMultiplier);

  for (const endpoint of chain) {
    try {
      const reply = await complete(endpoint, model, messages, maxTokens);
      const cost = replyCost(tier, getSetting<TierSettings>("tiers"), reply.tokensIn, reply.tokensOut);
      // Some providers don't report tokens; estimate about 4 characters a token so usage still counts.
      const tokens =
        reply.tokensIn + reply.tokensOut ||
        Math.ceil(messages.reduce((n, m) => n + tokenEstimate(m), 0) + reply.text.length / 4);
      // Weekday evenings count extra on plans with a peak multiplier.
      const now = Date.now();
      const peak = isPeakHour(now, PEAK_HOURS) ? peakMultiplierOf(planOf(user)) : 1;
      const units = tokens * multiplier * peak;
      record.run(user.id, input.mode, tier.id, model, endpoint.name, reply.tokensIn, reply.tokensOut, cost, units, 1, now, marking);
      return reply.text;
    } catch (error) {
      console.error(`[ai] ${endpoint.name} failed:`, error instanceof Error ? error.message : error);
      record.run(user.id, input.mode, tier.id, model, endpoint.name, 0, 0, 0, 0, 0, Date.now(), marking);
    }
  }
  if (images) {
    throw new HttpError(502, "The AI couldn't read the page images. Check that the model for reading scanned papers (on the AI tiers page) can read images.");
  }
  throw new HttpError(502, "The AI couldn't answer just now. Please try again in a moment.");
}

/* ---------- the private question writer ---------- */

/** A model on a home computer or rented GPU can be slow; give it longer than the shared AI. */
const WRITER_TIMEOUT_MS = 300_000;
/** The writer's longest reply when the admin hasn't set one: room for a thinking model's working and a batch of questions. */
export const WRITER_DEFAULT_TOKENS = 16_000;

/** The admin's private question writer, if one is set up. */
export function privateWriter(): (Endpoint & { model: string; maxTokens: number }) | null {
  const stored = getSetting<StoredWriter>("question_writer");
  if (!stored.url || !stored.model.trim()) return null;
  return {
    name: "Private writer",
    baseUrl: apiBase(stored.url),
    key: stored.keyEnc ? decrypt(stored.keyEnc) : "",
    model: stored.model.trim(),
    maxTokens: stored.maxTokens || WRITER_DEFAULT_TOKENS,
  };
}

/**
 * Like generate, but on the private question writer only: no gateway, no
 * providers and no failover, so what's sent never leaves machines the admin
 * runs. It costs the student nothing against their plan's limits.
 */
export async function generatePrivately(user: UserRow, input: GenerateInput, options: { parallel?: boolean } = {}): Promise<string> {
  const writer = privateWriter();
  if (!writer) throw new HttpError(503, "The private question writer isn't set up. Add it on the Question bank page.");
  checkAccess(user);
  checkProduct(user, input.mode);
  // The admin's batches send several requests at once, which a server like vLLM answers together.
  const lock = !options.parallel;
  if (lock && running.has(user.id)) throw new HttpError(429, "Wait for your last answer to finish, then try again.", "busy");
  if (lock) running.add(user.id);
  const tier = getSetting<TierSettings>("tiers").defaultTier;
  const messages: WireMessage[] = [{ role: "system", content: systemPrompt(user, tier, input) }, ...recentMessages(input.messages)];
  const record = db().prepare(
    "INSERT INTO usage (user_id, mode, tier, model, provider, tokens_in, tokens_out, cost, units, ok, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)"
  );
  try {
    // Thinking models spend part of the reply on their working, so the admin's limit applies, not the shared AI's.
    const reply = await complete(writer, writer.model, messages, writer.maxTokens, WRITER_TIMEOUT_MS);
    record.run(user.id, input.mode, tier, writer.model, writer.name, reply.tokensIn, reply.tokensOut, 1, Date.now());
    return reply.text;
  } catch (error) {
    console.error("[ai] Private writer failed:", error instanceof Error ? error.message : error);
    record.run(user.id, input.mode, tier, writer.model, writer.name, 0, 0, 0, Date.now());
    throw new HttpError(502, "The private question writer didn't answer. Check that it's running and that the server can reach it.");
  } finally {
    if (lock) running.delete(user.id);
  }
}

/** Pulls the JSON object out of a reply, even if the model wrapped it in other text. */
export function parseJsonReply<T>(text: string): T {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(text.slice(start, end + 1)) as T;
    } catch {
      /* fall through */
    }
  }
  throw new HttpError(502, "The AI's answer came back in the wrong shape. Please try again.");
}
