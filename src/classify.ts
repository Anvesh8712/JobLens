import type { Snapshot } from "./adapter";
export function classify(
  row: Snapshot["rows"][number],
  panel: Snapshot["detail"],
  now = Date.now(),
) {
  const detail = panel?.id === row.id ? panel : undefined;
  const labels = (detail?.labels || "") + " " + row.labels;
  const age = labels.match(
    /(\d+)\s*(minute|hour|day|week|month|second|year)s?\s+ago/i,
  );
  const unit: Record<string, number> = {
    minute: 60,
    hour: 3600,
    day: 86400,
    week: 604800,
    month: 2592000,
    year: 31536000,
    second: 1,
  };
  const posted =
    Date.parse(row.date) ||
    (age
      ? now - Number(age[1]) * 1000 * unit[age[2].toLowerCase()]
      : /just now/i.test(labels)
        ? now
        : 0);
  const { date, labels: unused, ...base } = row;
  return {
    ...base,
    url: "https://www.linkedin.com/jobs/view/" + row.id + "/",
    posted,
    description: detail?.description || "",
    repost: /\breposted\b/i.test(labels)
      ? "Reposted"
      : detail && /ago|just now/i.test(detail.labels)
        ? "Panel checked"
        : "Unverified",
    promoted: /\bpromoted\b/i.test(labels),
    viewed: /\bviewed\b/i.test(row.labels),
    applied: /\bapplied\b/i.test(labels),
  };
}
export type Job = ReturnType<typeof classify> & {
  descriptionComplete?: boolean;
  offset?: string;
  firstSeen: number;
  lastSeen: number;
  status: string;
  firstRun: string;
  lastRun: string;
};
