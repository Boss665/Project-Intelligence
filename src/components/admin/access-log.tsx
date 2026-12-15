"use client";

import useSWR from "swr";
import { EmptyState, ErrorNote, List, ListRow, LoadingRows, Page, PageHeader, Tag } from "@/components/ui/core";
import { getAccessLog, keys } from "@/lib/api";

/** Admin sign-ins and every change made in the panel, newest first. */
export function AccessLogScreen() {
  const { data, error, isLoading } = useSWR(keys.accessLog, getAccessLog);
  return (
    <Page>
      <PageHeader
        eyebrow="Admin"
        title="Access log"
        description="Every admin sign-in and every change made in this panel, newest first, kept for 180 days. A sign-in from an address not seen before is also emailed to the admin."
      />
      {error && <ErrorNote>Couldn&apos;t load the access log.</ErrorNote>}
      {isLoading && <LoadingRows count={4} />}
      {data && data.length === 0 && <EmptyState>Nothing yet.</EmptyState>}
      {data && data.length > 0 && (
        <List>
          {data.map((entry) => {
            const signIn = entry.action.startsWith("sign-in");
            return (
              <ListRow
                key={entry.id}
                title={<span className={signIn ? undefined : "font-mono text-[14px]"}>{signIn ? `Signed in, ${entry.action.slice(9, -1)}` : entry.action}</span>}
                meta={`${entry.at} · ${entry.who}`}
              >
                <Tag tone={signIn ? "info" : "neutral"}>{entry.ip === "local" ? "This computer" : entry.ip}</Tag>
              </ListRow>
            );
          })}
        </List>
      )}
    </Page>
  );
}
