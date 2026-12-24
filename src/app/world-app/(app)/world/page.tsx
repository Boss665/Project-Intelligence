import type { Metadata } from "next";
import { Suspense } from "react";
import { WorldScreen } from "@/components/world/world";
import { WorldShell } from "@/components/world/shell";
import { LoadingRows, Page } from "@/components/ui/core";

export const metadata: Metadata = { title: "World" };

/** Which world, tab and page is in the address, which is only known in the browser, so it loads inside Suspense. */
export default function WorldPage() {
  return (
    <Suspense
      fallback={
        <WorldShell>
          <Page wide>
            <LoadingRows count={4} />
          </Page>
        </WorldShell>
      }
    >
      <WorldScreen />
    </Suspense>
  );
}
