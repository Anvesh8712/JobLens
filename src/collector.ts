import { inspect, type Snapshot } from "./adapter";
import { save } from "./history";
export const tabId = Number(new URLSearchParams(location.search).get("tab"));
export async function read(
  action = "",
  key = "",
  offset = "",
): Promise<Snapshot> {
  if (!tabId || !globalThis.chrome?.scripting)
    throw Error("Click JobLens on a LinkedIn results tab.");
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId },
    func: inspect,
    args: [action, key, offset],
  });
  if (!result || result.error !== undefined)
    throw Error(result?.error || "Could not inspect LinkedIn.");
  return result;
}
export const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));
export class Collector {
  private pausedAt?: number;
  private pauseTime = 0;
  private lastPageAt?: number;
  private firstPageAt?: number;
  private pageSize = 0;
  get paused() {
    return this.pausedAt !== undefined;
  }
  set paused(value: boolean) {
    if (value && !this.paused) this.pausedAt = Date.now();
    if (!value && this.pausedAt !== undefined) {
      this.pauseTime += Date.now() - this.pausedAt;
      this.pausedAt = undefined;
    }
  }
  private clock() {
    return (this.pausedAt ?? Date.now()) - this.pauseTime;
  }
  remainingSeconds() {
    if (
      !this.progressTotal ||
      !this.morePages ||
      !this.pageSize ||
      this.lastPageAt === undefined ||
      this.firstPageAt === undefined
    )
      return;
    const average =
      this.pages > 1
        ? (this.lastPageAt - this.firstPageAt) / (this.pages - 1)
        : 20000;
    const left = Math.ceil(
      (this.progressTotal - this.processed) / this.pageSize,
    );
    return Math.max(
      1,
      Math.ceil(
        (left * Math.max(14700, average) - (this.clock() - this.lastPageAt)) /
          1000,
      ),
    );
  }
  restriction = "";
  block(message: string) {
    this.restriction = message;
    this.stopped = true;
    this.report(message);
  }

  stopped = false;
  pages = 0;
  processed = 0;
  total?: number;
  private initialOffset?: number;
  private morePages = false;
  get progressTotal() {
    return this.total &&
      this.processed <= this.total &&
      (!this.morePages || this.processed < this.total)
      ? this.total
      : undefined;
  }
  emptySearch = false;
  ids = new Set<string>();
  repeats = 0;
  constructor(
    public run: string,
    public report: (s: string) => void,
    private scan = read,
    private sleep = wait,
  ) {}
  async checkpoint(ms = 0) {
    if (ms) await this.sleep(ms);
    while (this.paused && !this.stopped) await this.sleep(300);
    if (this.stopped) throw Error(this.restriction || "Stopped");
  }
  async collect(manual: boolean, first = false) {
    let key = "",
      offset = "";
    const visited = new Set<string>();
    const request = async (action = "") => {
      await this.checkpoint();
      const result = await this.scan(action, key, offset);
      await this.checkpoint();
      return result;
    };
    if (first && !manual) {
      const original = await request();
      key = original.key;
      offset = original.offset;
      if (offset !== "0") {
        this.report("Opening first page");
        await request("first");
        await this.checkpoint(5000);
        const initial = await request();
        if (initial.offset !== "0")
          throw Error(
            "Could not load first page. Start from the open page instead.",
          );
      }
    }
    while (true) {
      this.report("Reading results");
      let page = await request();
      key = page.key;
      // Give client-side navigation time to replace stale cards and skeletons.
      for (
        let i = 0;
        i < 8 &&
        !page.empty &&
        (!page.rows.length ||
          visited.has(page.offset) ||
          page.rows.every((r) => this.ids.has(r.id)));
        i++
      ) {
        await this.checkpoint(1000);
        page = await request();
      }
      if (page.empty || !page.rows.length) {
        this.emptySearch = !manual && page.empty && this.pages === 0;
        if (page.empty)
          return this.pages
            ? "Stopped · No more jobs found"
            : "Stopped · No jobs found";
        return "Stopped · No job cards loaded in 8 seconds";
      }
      if (visited.has(page.offset)) return "Stopped · Page did not advance";
      offset = page.offset;
      this.initialOffset ??= Number(offset);
      if (!manual && page.total && page.total > this.initialOffset)
        this.total = page.total - this.initialOffset;
      this.report("Loading page " + (this.pages + 1));
      visited.add(offset);
      const rows = new Map(page.rows.map((r) => [r.id, r]));
      function merge(p: Snapshot) {
        if (p.offset !== offset) throw Error("Page changed unexpectedly.");
        for (const r of p.rows) rows.set(r.id, r);
        page = p;
      }
      if (!manual) {
        for (let i = 0; i < Math.min(100, page.slots); i += 5) {
          merge(await request("scroll" + i));
          await this.checkpoint(850);
        }
        if (page.slots) await request("scroll999");
        await this.checkpoint(1700);
        merge(await request());
      }
      page = { ...page, rows: [...rows.values()] };
      if (page.empty) return "Stopped · No jobs found";
      if (page.rows.every((row) => this.ids.has(row.id))) {
        this.repeats += rows.size;
        return "Stopped · No additional jobs on this page";
      }
      await save(page, this.run);
      for (const id of rows.keys()) {
        if (this.ids.has(id)) this.repeats++;
        this.ids.add(id);
      }
      this.pages++;
      this.processed += rows.size;
      this.lastPageAt = this.clock();
      this.firstPageAt ??= this.lastPageAt;
      this.pageSize = Math.max(this.pageSize, rows.size);
      this.morePages = page.next;
      this.report("Page saved");
      if (manual) return "Page added";
      if (!page.next) return "No next page detected";
      this.report("Waiting for next page");
      await this.checkpoint(10000);
      await request("next");
      await this.checkpoint(3000);
    }
  }
}
