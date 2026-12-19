// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://www.linkedin.com/jobs/search-results/?keywords=dev&currentJobId=42"}
import "fake-indexeddb/auto";
import { test, expect, beforeEach, vi } from "vitest";
import ai from "./ai.html?raw";
import classic from "./classic.html?raw";
import { inspect, type Snapshot } from "../src/adapter";
import { Collector, read } from "../src/collector";
import { jobs, save } from "../src/history";
import { matches, defaults } from "../src/filter";
import { duplicates } from "../src/duplicates";
const page = () => inspect("", "", "") as Snapshot;
beforeEach(async () => {
  await jobs.clear();
  document.body.innerHTML = ai;
  history.replaceState(
    null,
    "",
    "/jobs/search-results/?keywords=dev&currentJobId=42",
  );
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
test("AI title and panel-only repost matched by ID", async () => {
  await save(page(), "one");
  expect(await jobs.get("42")).toMatchObject({
    title: "Engineer",
    company: "Acme",
    repost: "Reposted",
  });
  expect(await jobs.get("43")).toMatchObject({
    repost: "Unverified",
    promoted: true,
  });
});
test("classic card and normalized cross-ID suspicion", async () => {
  await save(page(), "one");
  document.body.innerHTML = classic;
  await save(page(), "two");
  const all = await jobs.toArray();
  expect(await jobs.get("44")).toMatchObject({
    applied: true,
    posted: Date.parse("2026-12-18"),
  });
  expect(duplicates(all).get("44")).toBe("42");
  all[2].description = "Different work";
  expect(duplicates(all).size).toBe(0);
  all[2].description = "ABOUT THE JOB Build tools";
  all[0].description = "About the job: build tools.";
  expect(duplicates(all).size).toBe(1);
});
test("unknown included, optional filters and exclusions", async () => {
  await save(page(), "one");
  const [a, b] = await jobs.toArray();
  expect(matches(a, defaults, "one", false)).toBe(false);
  expect(matches(b, defaults, "one", true)).toBe(true);
  for (const patch of [
    { promoted: true },
    { excludeCompanies: "alpha, BETA" },
    { excludeTitles: "dev" },
    { suspected: true },
    { seen: "Previously seen" },
  ])
    expect(matches(b, { ...defaults, ...patch }, "one", true)).toBe(false);
});
test("actual Next click accumulates pages and preserves history", async () => {
  document.querySelector("button")!.onclick = () => {
    history.pushState(null, "", "?keywords=dev&start=25");
    document.body.innerHTML = ai
      .split("<button>")[0]
      .replace("ref-42", "ref-99");
  };
  const c = new Collector(
    "one",
    () => {},
    async (...args) =>
      inspect(args[0] || "", args[1] || "", args[2] || "") as Snapshot,
    async () => {},
  );
  await c.collect(false, false);
  expect([c.pages, c.repeats, await jobs.count()]).toEqual([2, 1, 3]);
  const old = await jobs.get("43");
  await jobs.update("43", { status: "Interested" });
  await save(page(), "two");
  expect(await jobs.get("43")).toMatchObject({
    firstSeen: old!.firstSeen,
    firstRun: "one",
    lastRun: "two",
    status: "Interested",
  });
});
test("restrictions prevent navigation", () => {
  document.body.append("Too many requests");
  expect(inspect("next", "", "0").error).toMatch(/restriction/);
});
test("filter changes prevent navigation", () =>
  expect(inspect("next", "wrong", "0").error).toMatch(/filters/));
test("stop while paused prevents collection", async () => {
  const c = new Collector(
    "test",
    () => {},
    read,
    async () => {
      c.stopped = true;
    },
  );
  c.paused = true;
  await expect(c.collect(false, false)).rejects.toThrow("Stopped");
});
test("restart from page one without opening any job", async () => {
  history.replaceState(null, "", "?keywords=dev&currentJobId=42&start=50");
  document.querySelector("button")!.remove();
  const actions: string[] = [];
  const c = new Collector(
    "fresh",
    () => {},
    async (action = "", key = "", offset = "") => {
      actions.push(action);
      const before = inspect("", key, "") as Snapshot;
      if (action === "first")
        history.pushState(null, "", "?keywords=dev&currentJobId=42");
      if (action === "43") {
        history.pushState(null, "", "?keywords=dev&currentJobId=43");
        document.querySelector("a")!.href = "/jobs/view/43/";
      }
      return before;
    },
    async () => {},
  );
  await c.collect(false, true);
  expect(actions.filter((a) => a === "first" || a === "43")).toEqual(["first"]);
  expect((await jobs.get("43"))?.repost).toBe("Unverified");
});
test("manual collection never scrolls or clicks", async () => {
  const scan = vi.fn(async () => page());
  await new Collector(
    "manual",
    () => {},
    scan,
    async () => {},
  ).collect(true, false);
  expect(scan).toHaveBeenCalledExactlyOnceWith("", "", "");
  expect(await jobs.count()).toBe(2);
});
import { loadDescription } from "../src/details";
import { grokLink } from "../src/share";
test("stores company logos and readable descriptions and retains them on refresh", async () => {
  document.querySelector("section:last-child")!.append("\n\nDesign systems");
  await save(page(), "one");
  const first = await jobs.get("42");
  expect(first?.logo).toContain("media.licdn.com");
  expect(first?.description).toMatch(/Build tools\s*\n\nDesign systems/);
  document.querySelector("img")!.src = "https://example.org/company-logo";
  document.querySelector("section:last-child")!.remove();
  expect(page().rows[0].logo).toBe("");
  await save(page(), "two");
  expect((await jobs.get("42"))?.description).toBe(first?.description);
  expect((await jobs.get("42"))?.logo).toBe(first?.logo);
});
test("only stores matching on-demand descriptions and preserves status", async () => {
  await save(page(), "one");
  await jobs.update("43", { status: "Interested" });
  const job = (await jobs.get("43"))!;
  await expect(
    loadDescription(
      job,
      async () => page(),
      async () => {},
    ),
  ).rejects.toThrow("matching");
  expect((await jobs.get("43"))?.description).toBe("");
  const refreshed = {
    ...page(),
    detail: {
      id: "43",
      description: "Work with us",
      labels: "Reposted 1 hour ago",
    },
  };
  const scan = vi
    .fn()
    .mockResolvedValueOnce(page())
    .mockResolvedValueOnce(page())
    .mockResolvedValue(refreshed);
  await loadDescription(job, scan, async () => {});
  expect(await jobs.get("43")).toMatchObject({
    description: "Work with us",
    status: "Interested",
    repost: "Reposted",
    firstRun: "one",
  });
});
test("Grok shares only a canonical application request with the configured bot", () => {
  const link = new URL(grokLink("42", "https://x.ai/bot/example?ignored=true"));
  expect(link.protocol).toBe("grokbot:");
  expect(link.searchParams.get("id")).toBe("example");
  expect(link.searchParams.get("text")).toBe(
    "Please apply to this job using my usual application workflow. https://www.linkedin.com/jobs/view/42/",
  );
  expect(new URL(grokLink("42")).searchParams.has("id")).toBe(false);
  expect(() => grokLink("42&text=other")).toThrow();
});
import {
  settings,
  deliveries,
  sendJob,
  parseKey,
  parseEndpoint,
} from "../src/webhook";
const endpoint =
  "https://api2.cursor.sh/automations/webhook/00000000-0000-4000-8000-000000000000";
test("only accepts routine URLs on the exact HTTPS host", () => {
  expect(parseEndpoint(endpoint + "/")).toBe(endpoint);
  for (const invalid of [
    endpoint + "?redirect=x",
    endpoint.replace("https", "http"),
    endpoint.replace(".sh/", ".sh.example.com/"),
    endpoint + "#token",
    "",
  ])
    expect(() => parseEndpoint(invalid)).toThrow();
});
test("a legacy key alone cannot send to a new routine", async () => {
  await settings.delete("endpoint");
  await settings.put("legacy", "key");
  const post = vi.fn();
  await expect(sendJob("42", vi.fn(), post)).rejects.toThrow(/URL/);
  expect(post).not.toHaveBeenCalled();
});
beforeEach(async () => {
  await deliveries.clear();
  await settings.clear();
  await settings.put(endpoint, "endpoint");
});
test("key or full header is normalized without accepting header injection", () => {
  for (const value of [
    "abc-123",
    "Bearer abc-123",
    "Authorization: Bearer abc-123",
    '"Authorization: Bearer abc-123"',
    "“Authorization: Bearer abc-123”",
  ])
    expect(parseKey(value)).toBe("abc-123");
  expect(() => parseKey("abc\nInjected: value")).toThrow();
});
test("sends exactly four fields once and leaves application status intact", async () => {
  await save(page(), "one");
  const post = vi.fn().mockResolvedValue({ ok: true, status: 202 });
  await settings.put("fake-test", "key");
  await sendJob("42", vi.fn(), post);
  expect(post).toHaveBeenCalledWith(
    endpoint,
    expect.objectContaining({
      method: "POST",
      redirect: "error",
      credentials: "omit",
      headers: {
        Authorization: "Bearer fake-test",
        "Content-Type": "application/json",
      },
    }),
  );
  expect(JSON.parse(post.mock.calls[0][1].body)).toEqual({
    url: "https://www.linkedin.com/jobs/view/42/",
    title: "Engineer",
    company: "Acme",
    description: "Build tools",
  });
  expect((await jobs.get("42"))?.status).toBe("Unread");
  await expect(sendJob("42", vi.fn(), post, true)).rejects.toThrow();
  expect(post).toHaveBeenCalledTimes(1);
});
test("missing key, description or applied job blocks sending", async () => {
  await save(page(), "one");
  const post = vi.fn();
  await expect(sendJob("42", vi.fn(), post)).rejects.toThrow(/key/);
  await settings.put("fake", "key");
  await expect(sendJob("43", vi.fn(), post)).rejects.toThrow(/description/);
  await jobs.update("42", { status: "Applied" });
  await expect(sendJob("42", vi.fn(), post)).rejects.toThrow(/applied/);
  expect(post).not.toHaveBeenCalled();
});
test("loads missing description and handles rejected and uncertain deliveries", async () => {
  await save(page(), "one");
  await settings.put("fake", "key");
  const post = vi
    .fn()
    .mockResolvedValueOnce({ ok: false, status: 401 })
    .mockRejectedValueOnce(Error("timeout"));
  await sendJob(
    "43",
    async (j) => {
      await jobs.update(j.id, { description: "Full description" });
    },
    post,
  );
  expect(JSON.parse(post.mock.calls[0][1].body).description).toBe(
    "Full description",
  );
  expect((await deliveries.get("43"))?.state).toBe("Failed");
  await sendJob("43", vi.fn(), post);
  expect((await deliveries.get("43"))?.state).toBe("Check Grok");
  await expect(sendJob("43", vi.fn(), post)).rejects.toThrow();
  expect(post).toHaveBeenCalledTimes(2);
});
test("rolling posting windows include exact boundaries and exclude older or unknown dates", async () => {
  await save(page(), "one");
  const job = (await jobs.get("43"))!;
  const now = Date.now();
  const included = (days: string, posted: number) =>
    matches({ ...job, posted }, { ...defaults, days }, "one", false, now);
  for (const [days, hours] of [
    ["4 hours", 4],
    ["6 hours", 6],
    ["1 day", 24],
  ] as const) {
    const boundary = now - hours * 3600000;
    expect(included(days, boundary)).toBe(true);
    expect(included(days, boundary - 1)).toBe(false);
    expect(included(days, 0)).toBe(false);
  }
  expect(included("Any time", 0)).toBe(true);
});
test("explicit no-results stops immediately even with recommendations and Next", async () => {
  document.body.insertAdjacentHTML(
    "afterbegin",
    "<h2>No matching jobs found</h2>",
  );
  const scan = vi.fn(async () => page()),
    sleep = vi.fn(async () => {});
  const c = new Collector("empty", () => {}, scan, sleep);
  expect(await c.collect(false)).toContain("No jobs found");
  expect(scan).toHaveBeenCalledTimes(1);
  expect(sleep).not.toHaveBeenCalled();
  expect(c.emptySearch).toBe(true);
  expect(await jobs.count()).toBe(0);
});
test("blank results time out without navigating", async () => {
  document.body.innerHTML = "";
  const sleep = vi.fn(async () => {});
  const c = new Collector(
    "empty",
    () => {},
    async () => page(),
    sleep,
  );
  expect(await c.collect(false, false)).toContain("8 seconds");
  expect(sleep).toHaveBeenCalledTimes(8);
  expect(c.pages).toBe(0);
});
test("slow cards are collected and an all-repeat subset ends pagination", async () => {
  const first = { ...page(), slots: 0 };
  let calls = 0,
    next = 0;
  const c = new Collector(
    "slow",
    () => {},
    async (action) => {
      if (action === "next") next++;
      if (++calls < 3) return { ...first, rows: [] };
      return next
        ? { ...first, offset: "25", rows: first.rows.slice(1) }
        : first;
    },
    async () => {},
  );
  expect(await c.collect(false, false)).toContain("No additional jobs");
  expect([next, c.pages, c.ids.size, c.repeats, await jobs.count()]).toEqual([
    1, 1, 2, 1, 2,
  ]);
});
test("result totals accept thousands separators and ignore lower bounds", () => {
  document.body.insertAdjacentHTML("afterbegin", "<p>1,210 results</p>");
  expect(page().total).toBe(1210);
  document.querySelector("p")!.textContent = "1,000+ results";
  expect(page().total).toBeUndefined();
});
test("progress accounts for starting offset without detail checks", async () => {
  const original = page();
  const states: number[] = [];
  const collector: Collector = new Collector(
    "progress",
    () => states.push(collector.processed),
    async () => ({
      ...original,
      rows: [original.rows[0]],
      total: 26,
      offset: "25",
      next: false,
      slots: 0,
    }),
    async () => {},
  );
  await collector.collect(false);
  expect(collector.progressTotal).toBe(1);
  expect(states.slice(-2)).toEqual([0, 1]);
});
import { backgroundDetail, needAccess } from "../src/backgroundDetail";
test("ETA counts down from the first page, excluding pauses", async () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
  try {
    const source = { ...page(), total: 6, slots: 0 };
    const c = new Collector(
      "eta",
      () => {},
      async () => source,
      async (ms) => {
        if (ms !== 10000) return;
        expect(c.remainingSeconds()).toBe(40);
        clock.mockReturnValue(6000);
        c.paused = true;
        clock.mockReturnValue(26000);
        expect(c.remainingSeconds()).toBe(35);
        c.paused = false;
        expect(c.remainingSeconds()).toBe(35);
        c.stopped = true;
      },
    );
    await expect(c.collect(false)).rejects.toThrow("Stopped");
  } finally {
    clock.mockRestore();
  }
});
test("uses a matching search panel without a second tab", async () => {
  const c = new Collector("panel", () => {});
  const result = await backgroundDetail(
    "42",
    c,
    new AbortController().signal,
    async () => page(),
  );
  expect(result.detail?.description).toBe("Build tools");
});
test("opens a separate tab only for the requested job and closes it after reading", async () => {
  const c = new Collector("single", () => {});
  const search = page();
  const url = "https://www.linkedin.com/jobs/view/43/";
  const create = vi.fn(async () => ({ id: 71 }));
  const remove = vi.fn(async () => {});
  const contains = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
  vi.stubGlobal("chrome", {
    permissions: { contains },
    tabs: {
      create,
      remove,
      get: async () => ({ url, status: "complete", active: false }),
    },
    scripting: {
      executeScript: async ({ func, args }: any) => {
        history.pushState(null, "", url);
        document.body.innerHTML =
          '<h1>Developer</h1><div id="job-details">Build work tools</div>';
        return [{ result: func(...args) }];
      },
    },
  });
  try {
    const run = () =>
      backgroundDetail(
        "43",
        c,
        new AbortController().signal,
        async () => search,
        async () => {},
      );
    await expect(run()).rejects.toThrow(needAccess);
    expect(create).not.toHaveBeenCalled();
    const result = await run();
    expect(result.detail).toMatchObject({
      id: "43",
      description: "Build work tools",
    });
    expect(create).toHaveBeenCalledExactlyOnceWith({ active: false, url });
    expect(remove).toHaveBeenCalledWith(71);
    expect(c.stopped).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});
test("idle lookup uses the job URL when a saved offset exceeds the live result count", async () => {
  await save({ ...page(), offset: "350" }, "old");
  const job = (await jobs.get("43"))!;
  history.pushState(null, "", "?currentJobId=43&start=350");
  document.body.innerHTML = "<p>242 results</p><h2>No results found</h2>";
  const scan = vi.fn(async () => page());
  const url = "https://www.linkedin.com/jobs/view/43/";
  const create = vi.fn(async () => ({ id: 22 }));
  const remove = vi.fn(async () => {});
  vi.stubGlobal("chrome", {
    permissions: {
      contains: vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true),
    },
    tabs: {
      create,
      remove,
      get: async () => ({ url, status: "loading", active: false }),
    },
    scripting: {
      executeScript: async ({ func, args }: any) => {
        history.pushState(null, "", url);
        document.body.innerHTML =
          "<section><div><h2>About the job</h2></div><p>Actual job description</p></section>";
        return [{ result: func(...args) }];
      },
    },
  });
  try {
    await expect(loadDescription(job, scan, async () => {})).rejects.toThrow(
      needAccess,
    );
    expect(create).not.toHaveBeenCalled();
    await loadDescription(job, scan, async () => {});
    expect(scan.mock.calls).toEqual([[], []]);
    expect(create).toHaveBeenCalledExactlyOnceWith({ active: false, url });
    expect(remove).toHaveBeenCalledWith(22);
    expect((await jobs.get("43"))?.description).toBe("Actual job description");
  } finally {
    vi.unstubAllGlobals();
  }
});
test("access restriction cannot trigger a direct fallback", async () => {
  await save(page(), "one");
  const job = (await jobs.get("43"))!;
  await expect(
    loadDescription(job, async () => {
      throw Error("Access restriction detected");
    }),
  ).rejects.toThrow("Access restriction");
});
import { needsDescription } from "../src/description";
test("reopens old previews and leaves ordinary endings intact", () => {
  for (const preview of [
    "Overview… more",
    "Intro\n... more",
    "Text\nShow more",
    "x".repeat(20000),
  ])
    expect(needsDescription(preview)).toBe(true);
  expect(needsDescription("x".repeat(20000), true)).toBe(false);
  expect(needsDescription("You will learn more")).toBe(false);
});
test("expands only the matching description and keeps text beyond 20,000 characters", async () => {
  const section = document.querySelector("section:last-child")!;
  section.insertAdjacentHTML("beforeend", "<button>… more</button>");
  const more = section.querySelector("button")!;
  const expand = vi.fn(() => {
    section.innerHTML =
      "<div><h2>About the job</h2></div>" +
      "Full ".repeat(5000) +
      "Last requirement\n<button>Show less</button>";
  });
  more.onclick = expand;
  const menu = document.createElement("button");
  menu.textContent = "More";
  const outside = vi.fn();
  menu.onclick = outside;
  document.body.prepend(menu);
  await save(page(), "one");
  expect((await jobs.get("42"))?.description).toBe("");
  inspect("expand:43", "", "0");
  expect(expand).not.toHaveBeenCalled();
  await loadDescription(
    (await jobs.get("42"))!,
    async (a = "", k = "", o = "") => inspect(a, k, o) as Snapshot,
    async () => {},
  );
  const saved = await jobs.get("42");
  expect(saved?.description.length).toBeGreaterThan(20000);
  expect(saved?.description.endsWith("Last requirement")).toBe(true);
  expect(expand).toHaveBeenCalledTimes(1);
  expect(outside).not.toHaveBeenCalled();
});
test("delayed expansion clicks once and never returns a preview", () => {
  history.pushState(null, "", "/jobs/view/42/");
  document.body.innerHTML =
    '<div class="jobs-description"><div id="job-details">Preview</div><button>Show more</button></div>';
  const click = vi.fn();
  document.querySelector("button")!.onclick = click;
  for (let i = 0; i < 3; i++)
    expect(inspect("view", "", "42").detail?.description).toBe("");
  expect(click).toHaveBeenCalledTimes(1);
});
test("does not submit a cached preview if expansion fails", async () => {
  await save(page(), "one");
  await jobs.update("43", {
    description: "Short version ... more",
    descriptionComplete: false,
  });
  await settings.put("fake", "key");
  const load = vi.fn(),
    post = vi.fn();
  await expect(sendJob("43", load, post)).rejects.toThrow("Nothing sent");
  expect(load).toHaveBeenCalledTimes(1);
  expect(post).not.toHaveBeenCalled();
});
