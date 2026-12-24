import type { ComponentProps } from "react";
import type { Category, EntryType } from "@/lib/worlds";
import { WorldIcon } from "./icons";

/** The icon for a wiki page's category; `own` is the world's own categories. */
export function TypeIcon({ type, own, ...props }: { type: EntryType; own: readonly Category[] } & Omit<ComponentProps<typeof WorldIcon>, "name" | "type">) {
  return <WorldIcon name={own.find((c) => c.id === type)?.icon ?? type} {...props} />;
}
