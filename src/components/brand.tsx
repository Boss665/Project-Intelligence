import { APP_NAME } from "@/lib/config";
import { Tag } from "./ui/core";

export function Brand({ tag }: { tag?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span aria-hidden="true" className="size-7 shrink-0 rounded-lg bg-accent" />
      <span className="truncate font-display text-base font-semibold">{APP_NAME}</span>
      {tag && <Tag>{tag}</Tag>}
    </div>
  );
}
