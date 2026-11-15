"use client";

import { useEffect, type ReactNode } from "react";
import useSWR from "swr";
import { getMe, go, keys } from "@/lib/api";

/**
 * Shows the admin panel only to admins. This is for tidiness: the server
 * checks every admin request itself, so hiding the screens isn't the lock.
 */
export function AdminGate({ children }: { children: ReactNode }) {
  const { data: me } = useSWR(keys.me, getMe);
  const allowed = me?.role === "admin";

  useEffect(() => {
    if (me && !allowed) go("/");
  }, [me, allowed]);

  if (!allowed) return <p className="p-8 text-muted">Checking your access…</p>;
  return <>{children}</>;
}
