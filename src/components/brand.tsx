import { APP_NAME } from "@/lib/config";
import { Tag } from "./ui/core";

export function Brand({ tag }: { tag?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span aria-hidden="true" className="brand-mark size-7 shrink-0 rounded-lg" />
      <span className="truncate font-display text-[15px] font-semibold [font-stretch:106%]">{APP_NAME}</span>
      {tag && <Tag>{tag}</Tag>}
    </div>
  );
}
