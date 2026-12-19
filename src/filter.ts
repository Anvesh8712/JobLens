import type { Job } from "./classify";
export const defaults = {
  search: "",
  title: "",
  company: "",
  location: "",
  excludeCompanies: "",
  excludeTitles: "",
  days: "Any time",
  seen: "Any history",
  repost: "Hide reposts",
  status: "All statuses",
  promoted: false,
  viewed: false,
  applied: false,
  suspected: false,
  dismissed: true,
};
export function matches(
  j: Job,
  f: typeof defaults,
  run: string,
  duplicate: boolean,
) {
  const has = (s: string, q: string) =>
    s.toLowerCase().includes(q.trim().toLowerCase());
  const exclude = (s: string, list: string) =>
    list.split(/[,\n]/).some((q) => q.trim() && has(s, q));
  return (
    has([j.title, j.company, j.location, j.description].join(" "), f.search) &&
    has(j.title, f.title) &&
    has(j.company, f.company) &&
    has(j.location, f.location) &&
    !exclude(j.company, f.excludeCompanies) &&
    !exclude(j.title, f.excludeTitles) &&
    (f.days === "Any time" ||
      j.posted >= Date.now() - parseInt(f.days) * 86400000) &&
    (f.seen === "Any history" || (f.seen === "New") === (j.firstRun === run)) &&
    (f.repost === "All listings" ||
      (f.repost === "Hide reposts"
        ? j.repost !== "Reposted"
        : j.repost === f.repost)) &&
    (f.status === "All statuses"
      ? !(f.dismissed && j.status === "Dismissed")
      : j.status === f.status) &&
    !(
      (f.promoted && j.promoted) ||
      (f.viewed && j.viewed) ||
      (f.applied && (j.applied || j.status === "Applied")) ||
      (f.suspected && duplicate)
    )
  );
}
