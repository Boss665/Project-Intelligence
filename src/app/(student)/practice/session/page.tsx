import type { Metadata } from "next";
import { Suspense } from "react";
import { PracticeSessionScreen } from "@/components/student/practice-session";
import { LoadingRows, Page } from "@/components/ui/core";

export const metadata: Metadata = { title: "Practice" };

/** The session id is in the address (?id=…), which is only known in the browser, so it loads inside Suspense. */
export default function Page_() {
  return (
    <Suspense
      fallback={
        <Page>
          <LoadingRows count={3} />
        </Page>
      }
    >
      <PracticeSessionScreen />
    </Suspense>
  );
}
