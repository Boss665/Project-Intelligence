/**
 * Which product each AI request belongs to, and whether a plan covers it.
 * A plan can cover Study, Chat or both (the admin sets this on Plans & limits).
 * Worldbuilder is in private testing: only the Contributor plan covers it.
 */
import type { Mode, Plan, Product } from "./types";

/** The plans the app ships with: they can be changed but not removed. */
export const BUILT_IN_PLANS = ["trial", "studylite", "standard", "plus", "contributor"];

/**
 * The admin's plan, which the admin can also give testers. It isn't sold, and
 * anyone on it keeps access when their trial or paid time ends.
 */
export const CONTRIBUTOR_PLAN = "contributor";

/** The products a plan can be set to cover. */
export const PRODUCTS: ReadonlyArray<{ id: Product; name: string; blurb: string }> = [
  { id: "study", name: "Study", blurb: "Study help, flashcards, worksheets, tutoring" },
  { id: "chat", name: "Chat", blurb: "Everyday chat on the Chat site" },
];

/** The everyday chat is the Chat site and world is Worldbuilder; everything else is Study. */
export function productOfMode(mode: Mode): Product {
  return mode === "general" ? "chat" : mode === "world" ? "world" : "study";
}

/** Which of Study and Chat a plan covers. Plans saved before products existed cover both. */
export function productsOf(plan: Pick<Plan, "products"> | undefined): Product[] {
  const list = plan?.products?.filter((p) => p === "study" || p === "chat");
  return list && list.length > 0 ? list : ["study", "chat"];
}

export function planIncludes(plan: Pick<Plan, "id" | "products"> | undefined, product: Product) {
  // To open Worldbuilder to paid plans, add it to PRODUCTS and let the admin set it like the others.
  if (product === "world") return plan?.id === CONTRIBUTOR_PLAN;
  return productsOf(plan).includes(product);
}

export function productName(product: Product) {
  return product === "world" ? "Worldbuilder" : (PRODUCTS.find((p) => p.id === product)?.name ?? product);
}
