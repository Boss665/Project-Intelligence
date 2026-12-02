import type { Metadata } from "next";
import { Suspense } from "react";
import { RelaxPlayScreen } from "@/components/student/relax";
import { LoadingRows, Page } from "@/components/ui/core";

export const metadata: Metadata = { title: "Games" };

/** Which game is in the address (?game=…), which is only known in the browser, so it loads inside Suspense. */
export default function Page_() {
  return (
    <Suspense
      fallback={
        <Page>
          <LoadingRows count={2} />
        </Page>
      }
    >
      <RelaxPlayScreen />
    </Suspense>
  );
}
