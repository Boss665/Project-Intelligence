"use client";

import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import useSWR from "swr";
import { getSpendSettings, getUsage, keys } from "@/lib/api";
import { COST_CURRENCY } from "@/lib/config";

/**
 * Warns the admin, on every admin screen, once this month's estimated AI
 * cost passes the alert share of the monthly spend limit (Usage screen).
 */
export function SpendBanner() {
  const { data: spend } = useSWR(keys.spend, getSpendSettings);
  const { data: month } = useSWR(keys.usage("month"), () => getUsage("month"), { refreshInterval: 5 * 60_000 });

  const limit = Number(spend?.monthlyLimit);
  const alertAt = Number(spend?.alertPercent) || 80;
  if (!spend || !month || !(limit > 0)) return null;
  const share = (month.estimatedCost / limit) * 100;
  if (share < alertAt) return null;

  const over = share >= 100;
  const cost = `${COST_CURRENCY}${month.estimatedCost.toFixed(2)}`;
  return (
    <div
      role="status"
      className={`flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-5 py-2.5 text-[14px] ${
        over ? "border-danger-bg bg-danger-bg text-danger-ink" : "border-warn-bg bg-warn-bg text-warn-ink"
      }`}
    >
      <AlertTriangle size={16} aria-hidden="true" />
      <span className="font-medium">
        {over
          ? `This month's AI cost (${cost}) has reached your ${COST_CURRENCY}${limit} limit.`
          : `This month's AI cost is ${cost}, ${Math.floor(share)}% of your ${COST_CURRENCY}${limit} limit.`}
      </span>
      <span>
        {over && spend.blockAtLimit ? "Students can't send messages until next month or until you raise it." : ""}{" "}
        <Link href="/admin/usage" className="underline underline-offset-4">
          Usage
        </Link>
      </span>
    </div>
  );
}
