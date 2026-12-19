import type { Job } from "./classify";
const normalize = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, " ")
    .trim();
export function duplicates(jobs: Job[]) {
  const groups = new Map<string, Job[]>(),
    matches = new Map<string, string>();
  for (const j of [...jobs].sort((a, b) => a.firstSeen - b.firstSeen)) {
    const parts = [j.title, j.company, j.location].map(normalize);
    if (parts.includes("")) continue;
    const key = parts.join("|"),
      group = groups.get(key) || [];
    const other = group.find(
      (x) =>
        !x.description ||
        !j.description ||
        normalize(x.description) === normalize(j.description),
    );
    if (other) matches.set(j.id, other.id);
    group.push(j);
    groups.set(key, group);
  }
  return matches;
}
