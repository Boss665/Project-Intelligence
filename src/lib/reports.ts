import type { ReportReason } from "./types";

/** What students pick from when they report a question, and how the admin sees it. */
export const REPORT_REASONS: ReadonlyArray<{ value: ReportReason; label: string }> = [
  { value: "wrong-answer", label: "The answer or marking is wrong" },
  { value: "unclear", label: "The question isn't clear" },
  { value: "mistake", label: "A typo or missing information" },
  { value: "other", label: "Something else" },
];

/** Different students who report a question before it's taken out of drills until the admin checks it. */
export const PULL_AFTER_REPORTS = 3;
