import Dexie from "dexie";
import { classify, type Job } from "./classify";
import type { Snapshot } from "./adapter";
const db = new Dexie("JobLens");
db.version(1).stores({ jobs: "id,firstSeen,lastSeen,lastRun" });
export const jobs = db.table<Job, string>("jobs");
export async function save(page: Snapshot, run: string) {
  await db.transaction("rw", jobs, async () => {
    const old = await jobs.bulkGet(page.rows.map((r) => r.id));
    const now = Date.now();
    await jobs.bulkPut(
      page.rows.map((row, i) => {
        const j = classify(row, page.detail, now),
          prev = old[i];
        return {
          ...j,
          logo: j.logo || prev?.logo || "",
          offset: page.offset,
          company: j.company || prev?.company || "",
          location: j.location || prev?.location || "",
          posted: j.posted || prev?.posted || 0,
          descriptionComplete: !!j.description || !!prev?.descriptionComplete,
          description: j.description || prev?.description || "",
          repost:
            prev?.repost === "Reposted" || j.repost === "Unverified"
              ? prev?.repost || j.repost
              : j.repost,
          applied: j.applied || !!prev?.applied,
          firstSeen: prev?.firstSeen || now,
          lastSeen: now,
          firstRun: prev?.firstRun || run,
          lastRun: run,
          status: prev?.status || "Unread",
        };
      }),
    );
  });
}
