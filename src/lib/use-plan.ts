"use client";

import useSWR from "swr";
import { getMe, getPlans, keys } from "./api";
import { CONTRIBUTOR_PLAN, planIncludes } from "./products";

/** The signed-in student's plan (admins are on Contributor), and what it includes. */
export function useMyPlan() {
  const { data: me } = useSWR(keys.me, getMe);
  const { data: plans } = useSWR(keys.plans, getPlans);
  const plan = plans?.find((p) => p.id === (me?.role === "admin" ? CONTRIBUTOR_PLAN : me?.planId));
  return {
    plan,
    /** Unknown until loaded; then false on plans without Tutoring (Light). */
    tutoring: me?.role === "admin" || plan?.tutoring !== false,
    /** False on plans without question bank drills (Light). */
    practice: me?.role === "admin" || plan?.practice !== false,
    /** False on plans with L1 test papers only (Light). */
    allPapers: me?.role === "admin" || plan?.allPapers !== false,
    /** Whether Worldbuilder is open to them; false until the plan has loaded. */
    worldbuilder: planIncludes(plan, "world"),
  };
}
