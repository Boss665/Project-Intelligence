/**
 * Which product each AI request belongs to, and whether a plan covers it.
 * A plan can cover Study, Chat or both (the admin sets this on Plans & limits).
 */
import type { Mode, Plan, Product } from "./types";

/** The plans the app ships with: they can be changed but not removed. */
export const BUILT_IN_PLANS = ["trial", "basic", "pro", "max", "chat", "chatpro", "unified", "contributor"];

/**
 * The admin's plan, which the admin can also give testers. It isn't sold, and
 * anyone on it keeps access when their trial or paid time ends.
 */
export const CONTRIBUTOR_PLAN = "contributor";

export const PRODUCTS: ReadonlyArray<{ id: Product; name: string; blurb: string }> = [
  { id: "study", name: "Study", blurb: "Study help, flashcards, worksheets, tutoring" },
  { id: "chat", name: "Chat", blurb: "Everyday chat on the Chat site" },
];

/** The everyday chat is the Chat site; everything else is Study. */
export function productOfMode(mode: Mode): Product {
  return mode === "general" ? "chat" : "study";
}

/** The products a plan covers. Plans saved before products existed cover both. */
export function productsOf(plan: Pick<Plan, "products"> | undefined): Product[] {
  const list = plan?.products?.filter((p) => p === "study" || p === "chat");
  return list && list.length > 0 ? list : ["study", "chat"];
}

export function planIncludes(plan: Pick<Plan, "products"> | undefined, product: Product) {
  return productsOf(plan).includes(product);
}

export function productName(product: Product) {
  return PRODUCTS.find((p) => p.id === product)?.name ?? product;
}
