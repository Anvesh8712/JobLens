import { Progress } from "./progress";
import { GrokProvider, GrokSettings } from "./grok";
import { useEffect, useState, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { liveQuery } from "dexie";
import {
  ScanSearch,
  Search,
  SlidersHorizontal,
  Database,
  Layers,
  Copy,
  Repeat2,
  Sparkles,
  ListFilter,
  Play,
  FilePlus2,
  Download,
} from "lucide-react";
import { jobs } from "./history";
import { duplicates } from "./duplicates";
import { matches, defaults, postingHours } from "./filter";
import { Collector, read } from "./collector";
import type { Job } from "./classify";
import "./style.css";
import { Logo, Details, Share } from "./details";
const statuses = ["Unread", "Reviewed", "Interested", "Applied", "Dismissed"];
const date = (n: number) =>
  n
    ? new Date(n).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "—";
function download(records: Job[], csv: boolean) {
  const rows = records.map(({ logo, offset, ...row }) => row);
  const keys = Object.keys(rows[0]) as (keyof (typeof rows)[number])[];
  const cell = (v: unknown) =>
    '"' +
    String(v)
      .replace(/^([\s]*[=+@-])/, "'$1")
      .replaceAll('"', '""') +
    '"';
  const data = csv
    ? [
        Object.keys(rows[0]).join(","),
        ...rows.map((j) => keys.map((k) => cell(j[k])).join(",")),
      ].join("\r\n")
    : JSON.stringify(rows, null, 2);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([data], { type: csv ? "text/csv" : "application/json" }),
  );
  a.download = "JobLens." + (csv ? "csv" : "json");
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function App() {
  const [selected, selectJob] = useState("");
  const [all, setAll] = useState<Job[]>([]),
    [run, setRun] = useState(localStorage.run || ""),
    [scope, setScope] = useState("Latest search");
  const [f, set] = useState<typeof defaults>(() => ({
    ...defaults,
    ...JSON.parse(localStorage.filters || "{}"),
  }));
  const [sort, order] = useState("Posted ↓"),
    [source, connect] = useState("Checking LinkedIn…"),
    [info, tell] = useState("Ready"),
    [work, start] = useState<Collector | null>(null),
    [verify, check] = useState(false),
    [first, fromFirst] = useState(true);
  useEffect(() => {
    const sub = liveQuery(() => jobs.toArray()).subscribe({
      next: setAll,
      error: (e) => tell(String(e)),
    });
    read()
      .then((p) =>
        connect(
          [
            p.query,
            "offset " + p.offset,
            ...Array.from(new URLSearchParams(p.key.split("?")[1]))
              .filter(([k]) => k !== "keywords")
              .map(([k, v]) => k + " = " + v),
          ].join(" · "),
        ),
      )
      .catch(() =>
        connect("Open LinkedIn Jobs and click the JobLens extension there."),
      );
    return () => sub.unsubscribe();
  }, []);
  useEffect(() => {
    localStorage.filters = JSON.stringify(f);
  }, [f]);
  const [, tick] = useState(0);
  useEffect(() => {
    if (f.days === "Any time") return;
    const timer = setInterval(() => tick((t) => t + 1), 60000);
    return () => clearInterval(timer);
  }, [f.days]);
  const now = Date.now();
  const activeJob = all.find((j) => j.id === selected);
  const dup = useMemo(() => duplicates(all), [all]);
  const list =
    scope === "Latest search" ? all.filter((j) => j.lastRun === run) : all;
  const emptySearch =
    scope === "Latest search" && !!run && !list.length && !work;
  const field = sort.startsWith("Posted") ? "posted" : "firstSeen";
  const counts = [
    list.length,
    list.filter((j) => j.firstRun === run).length,
    list.filter((j) => j.repost === "Reposted").length,
    list.filter((j) => dup.has(j.id)).length,
  ];
  const rows = list
    .filter((j) => matches(j, f, run, dup.has(j.id), now))
    .sort((a, b) =>
      !a[field] || !b[field]
        ? b[field] - a[field]
        : (sort.endsWith("↓") ? -1 : 1) * (a[field] - b[field]),
    );
  async function collect(manual: boolean) {
    const id = manual && run ? run : crypto.randomUUID();
    const c = new Collector(id, (msg) => {
      if (c.pages || c.emptySearch) {
        localStorage.run = id;
        setRun(id);
      }
      tell(
        msg +
          " · " +
          c.pages +
          " pages · " +
          c.ids.size +
          " jobs · " +
          c.repeats +
          " repeated IDs",
      );
    });
    start(c);
    setScope("Latest search");
    try {
      await navigator.locks.request(
        "joblens",
        { ifAvailable: true },
        async (lock) => {
          if (!lock) throw Error("Another dashboard is collecting.");
          c.report(await c.collect(manual, verify, first));
        },
      );
    } catch (e) {
      c.report(e instanceof Error ? e.message : String(e));
    } finally {
      start(null);
    }
  }
  const select = (name: keyof typeof f, values: string[]) => (
    <select
      aria-label={name}
      value={String(f[name])}
      onChange={(e) => set({ ...f, [name]: e.target.value })}
    >
      {values.map((v) => (
        <option key={v}>{v}</option>
      ))}
    </select>
  );
  const toggles = [
    "promoted",
    "viewed",
    "applied",
    "suspected",
    "dismissed",
  ] as const;
  return (
    <GrokProvider>
      <header>
        <strong>
          <ScanSearch size={29} /> JobLens
        </strong>
        <span>
          <Database size={14} /> Stored on this device <GrokSettings />
        </span>
      </header>
      <main>
        <aside>
          <div className="line">
            <b>
              <SlidersHorizontal size={16} /> Filters
            </b>
            <button className="text" onClick={() => set(defaults)}>
              Reset
            </button>
          </div>
          {(["company", "title", "location"] as const).map((k) => (
            <label key={k}>
              {k}
              <input
                value={f[k]}
                placeholder={"Any " + k}
                onChange={(e) => set({ ...f, [k]: e.target.value })}
              />
            </label>
          ))}
          <label>
            Posted within
            {select("days", ["Any time", ...Object.keys(postingHours)])}
          </label>
          <label>
            Repost status
            {select("repost", [
              "Hide reposts",
              "All listings",
              "Unverified",
              "Panel checked",
              "Reposted",
            ])}
          </label>
          <label>
            First seen
            {select("seen", ["Any history", "New", "Previously seen"])}
          </label>
          <label>
            My status{select("status", ["All statuses", ...statuses])}
          </label>
          <h4>Hide listings</h4>
          {toggles.map((k) => (
            <label className="toggle" key={k}>
              <input
                type="checkbox"
                checked={f[k]}
                onChange={(e) => set({ ...f, [k]: e.target.checked })}
              />
              {k === "suspected" ? "Possible duplicates" : k}
            </label>
          ))}
          {(["excludeCompanies", "excludeTitles"] as const).map((k) => (
            <label key={k}>
              {k === "excludeCompanies"
                ? "Exclude companies"
                : "Exclude titles"}
              <input
                placeholder="Comma-separated"
                value={f[k]}
                onChange={(e) => set({ ...f, [k]: e.target.value })}
              />
            </label>
          ))}
        </aside>
        <article>
          <div className="line">
            <h1>Job dashboard</h1>
            <select
              aria-label="Collection"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
            >
              <option>Latest search</option>
              <option>All history</option>
            </select>
          </div>
          <section className="source">
            <div className="line">
              <div className="context">
                <b title={source}>{source}</b>
                <small aria-live="polite">{info}</small>
              </div>
              {work ? (
                <>
                  <button
                    onClick={() => {
                      work.paused = !work.paused;
                      work.report(work.paused ? "Paused" : "Resuming");
                    }}
                  >
                    {work.paused ? "Resume" : "Pause"}
                  </button>
                  <button
                    onClick={() => {
                      work.stopped = true;
                      work.report("Stopping");
                    }}
                  >
                    Stop
                  </button>
                </>
              ) : (
                <>
                  <button onClick={() => collect(true)}>
                    <FilePlus2 />
                    Add current page
                  </button>
                  <button className="primary" onClick={() => collect(false)}>
                    <Play />
                    Start
                  </button>
                </>
              )}
            </div>
            {work && (
              <Progress
                label="Search results processed"
                done={work.processed}
                total={work.progressTotal}
                paused={work.paused || work.stopped}
              />
            )}
            <div className="options">
              <label className="toggle">
                <input
                  type="checkbox"
                  disabled={!!work}
                  checked={first}
                  onChange={(e) => fromFirst(e.target.checked)}
                />
                Start from page 1
              </label>
              <label className="toggle">
                <input
                  type="checkbox"
                  disabled={!!work}
                  checked={verify}
                  onChange={(e) => check(e.target.checked)}
                />
                Save descriptions & check reposts · may mark jobs viewed
              </label>
            </div>
          </section>
          <div className="stats">
            {[Layers, Sparkles, Repeat2, Copy, ListFilter].map((Icon, i) => (
              <section key={i}>
                <span>
                  <Icon />
                  {
                    [
                      "Total jobs",
                      "New",
                      "Reposted",
                      "Possible duplicates",
                      "Remaining",
                    ][i]
                  }
                </span>
                <strong>{counts[i] ?? rows.length}</strong>
              </section>
            ))}
          </div>
          <section>
            <div className="tools">
              <Search />
              <input
                type="search"
                placeholder="Search jobs, companies, locations…"
                value={f.search}
                onChange={(e) => set({ ...f, search: e.target.value })}
              />
              <select
                aria-label="Sort"
                value={sort}
                onChange={(e) => order(e.target.value)}
              >
                {["Posted ↓", "Posted ↑", "First seen ↓", "First seen ↑"].map(
                  (s) => (
                    <option key={s}>{s}</option>
                  ),
                )}
              </select>
              {[true, false].map((csv) => (
                <button
                  key={String(csv)}
                  disabled={!rows.length}
                  onClick={() => download(rows, csv)}
                >
                  <Download />
                  {csv ? "CSV" : "JSON"}
                </button>
              ))}
            </div>
            <div className="table">
              <table>
                <thead>
                  <tr>
                    {[
                      "Job & company",
                      "Location",
                      "Posted",
                      "First seen",
                      "Repost check",
                      "My status",
                      "Grok",
                    ].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((j) => (
                    <tr
                      key={j.id}
                      onClick={(e) => {
                        if (
                          (e.target as Element).closest(
                            "a,button,select,input,.delivery",
                          ) ||
                          window.getSelection()?.toString()
                        )
                          return;
                        selectJob(j.id);
                      }}
                    >
                      <td>
                        <div className="identity">
                          <Logo job={j} />
                          <div>
                            <button
                              className="jobTitle"
                              onClick={() => selectJob(j.id)}
                              title="Read job description"
                            >
                              {j.title}
                            </button>
                            <a
                              aria-label={"Open " + j.title + " on LinkedIn"}
                              target="_blank"
                              rel="noreferrer"
                              href={j.url}
                            >
                              ↗
                            </a>
                            <small>
                              {j.company} {j.firstRun === run && <em>NEW</em>}{" "}
                              {j.promoted && " · Promoted"}{" "}
                              {j.viewed && " · Viewed"}{" "}
                              {j.applied && " · Applied"}
                            </small>
                          </div>
                        </div>
                      </td>
                      <td>{j.location}</td>
                      <td>{date(j.posted)}</td>
                      <td title={"Last seen " + date(j.lastSeen)}>
                        {date(j.firstSeen)}
                      </td>
                      <td>
                        <span className="pill">{j.repost}</span>
                        {dup.has(j.id) && (
                          <small title={"Similar to " + dup.get(j.id)}>
                            Possible duplicate
                          </small>
                        )}
                      </td>
                      <td>
                        <select
                          aria-label={"Status for " + j.title}
                          value={j.status}
                          onChange={(e) =>
                            jobs.update(j.id, { status: e.target.value })
                          }
                        >
                          {statuses.map((s) => (
                            <option key={s}>{s}</option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <Share job={j} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!rows.length && (
                <center>
                  <Layers size={38} />
                  <h2>
                    {list.length
                      ? "No matching jobs"
                      : emptySearch
                        ? "No jobs found"
                        : "Your collection starts here"}
                  </h2>
                  {list.length
                    ? "Try changing your filters."
                    : emptySearch
                      ? "Try a broader search on LinkedIn. Previous jobs are available in All history."
                      : "Open a LinkedIn search, click JobLens, then choose Start to collect multiple pages."}
                </center>
              )}
            </div>
          </section>
          <p>
            New means first seen in the latest collection. Panel checked means
            no repost label was found. Posting times may be approximate.
          </p>
        </article>
      </main>
      {activeJob && (
        <Details
          key={activeJob.id}
          job={activeJob}
          busy={!!work}
          close={() => selectJob("")}
        />
      )}
    </GrokProvider>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
