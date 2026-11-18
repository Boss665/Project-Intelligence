/**
 * Which product each AI request belongs to, and whether a plan covers it.
 * A plan can cover Study, Chat or both (the admin sets this on Plans & limits).
 */
import type { Mode, Plan, Product } from "./types";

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
