"use client";

import useSWR from "swr";
import { getMe, getPlans, keys } from "./api";

/** The signed-in student's plan (admins are on Max (x5)), and what it includes. */
export function useMyPlan() {
  const { data: me } = useSWR(keys.me, getMe);
  const { data: plans } = useSWR(keys.plans, getPlans);
  const plan = plans?.find((p) => p.id === (me?.role === "admin" ? "max5" : me?.planId));
  return {
    plan,
    /** Unknown until loaded; then false on plans without Tutoring (Basic). */
    tutoring: me?.role === "admin" || plan?.tutoring !== false,
  };
}
