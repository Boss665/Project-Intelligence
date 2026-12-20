import type { Metadata } from "next";
import { Suspense } from "react";
import { ShopScreen } from "@/components/student/shop";
import { LoadingRows, Page } from "@/components/ui/core";

export const metadata: Metadata = { title: "Points shop" };

/** The section to open (?tab=…) is only known in the browser, so the shop loads inside Suspense. */
export default function Page_() {
  return (
    <Suspense
      fallback={
        <Page>
          <LoadingRows count={3} />
        </Page>
      }
    >
      <ShopScreen />
    </Suspense>
  );
}
