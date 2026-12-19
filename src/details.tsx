import { Progress } from "./progress";
import { useEffect, useRef, useState } from "react";
import { X, ExternalLink } from "lucide-react";
import type { Snapshot } from "./adapter";
import type { Job } from "./classify";
import {
  backgroundDetail,
  linkedinAccess,
  needAccess,
} from "./backgroundDetail";
import { read, wait, type Collector } from "./collector";
import { jobs } from "./history";
import { Apply } from "./grok";
import { grokLink } from "./share";

export function Logo({ job }: { job: Job }) {
  const [failed, fail] = useState("");
  return job.logo && failed !== job.logo ? (
    <img
      className="logo"
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      src={job.logo}
      onError={() => fail(job.logo)}
    />
  ) : (
    <div className="logo" aria-hidden="true">
      {job.company?.trim().slice(0, 2).toUpperCase() || "–"}
    </div>
  );
}
export function Share({ job, full = false }: { job: Job; full?: boolean }) {
  return <Apply job={job} full={full} load={loadDescription} />;
}
export async function loadDescription(job: Job, scan = read, sleep = wait) {
  const initial = await scan();
  let page = initial;
  if (initial.detail?.id !== job.id) {
    const onPage = initial.rows.some((r) => r.id === job.id);
    await scan(
      onPage ? job.id : "select:" + job.id + ":" + (job.offset || "0"),
      initial.key,
      initial.offset,
    );
    await sleep(onPage ? 2500 : 5000);
    page = await scan("", initial.key);
  }
  for (
    let i = 0;
    i < 6 && (page.detail?.id !== job.id || !page.detail.description);
    i++
  ) {
    await sleep(1000);
    page = await scan("", initial.key);
  }
  if (page.detail?.id !== job.id || !page.detail.description)
    throw Error(
      "LinkedIn did not show a matching description. Open the listing directly or retry from the original search.",
    );
  await storeDetail(job, page.detail);
}
async function storeDetail(job: Job, detail: NonNullable<Snapshot["detail"]>) {
  if (detail.id !== job.id || !detail.description) return;
  const { description, labels } = detail;
  const repost =
    job.repost === "Reposted" || /\breposted\b/i.test(labels)
      ? "Reposted"
      : /ago|just now/i.test(labels)
        ? "Panel checked"
        : job.repost;
  await jobs.update(job.id, { description, repost });
}
export function Details({
  job,
  work,
  close,
}: {
  job: Job;
  work: Collector | null;
  close: () => void;
}) {
  const startedWith = useRef(work);
  const dialog = useRef<HTMLDialogElement>(null);
  const [attempt, retry] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (job.description) return;
    const collector = attempt ? work : startedWith.current;
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    navigator.locks
      .request(
        collector ? "joblens-description" : "joblens",
        { signal },
        async () => {
          const latest = await jobs.get(job.id);
          if (!latest || latest.description || signal.aborted) return;
          if (collector) {
            const result = await backgroundDetail(job.id, collector, signal);
            if (result.detail && !signal.aborted)
              await storeDetail(latest, result.detail);
            return;
          }
          await loadDescription(latest, async (...args) => {
            signal.throwIfAborted();
            return read(...args);
          });
        },
      )
      .catch((e) => {
        if (!signal.aborted)
          setError(e instanceof Error ? e.message : String(e));
      });
    return () => controller.abort();
  }, [job.id, job.description, attempt]);
  return (
    <dialog
      ref={dialog}
      onClose={close}
      aria-label="Job description"
      onClick={(e) => {
        if (
          e.target === dialog.current &&
          e.clientX < dialog.current.getBoundingClientRect().left
        )
          dialog.current.close();
      }}
    >
      <div className="drawer">
        <div className="line">
          <Logo job={job} />
          <button
            aria-label="Close description"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        </div>
        <h2>{job.title}</h2>
        <div>{[job.company, job.location].filter(Boolean).join(" · ")}</div>
        <div className="actions">
          <Share job={job} full />
          <a href={job.url} target="_blank" rel="noreferrer">
            LinkedIn <ExternalLink size={14} />
          </a>
        </div>
        <details>
          <summary>Manual draft fallback</summary>
          <label>
            Bot ID or share link
            <input
              defaultValue={localStorage.grokBot || ""}
              placeholder="Use primary bot"
              onChange={(e) => (localStorage.grokBot = e.target.value.trim())}
            />
          </label>
          <small>
            <button
              onClick={() =>
                (window.location.href = grokLink(job.id, localStorage.grokBot))
              }
            >
              Open draft in Grok
            </button>
            Check the recipient and press Send in Grok Bot.
          </small>
        </details>
        <h3>About the job</h3>
        {job.description ? (
          <div className="description">{job.description}</div>
        ) : (
          <>
            {error ? (
              <>
                <p role="alert">{error}</p>
                {error === needAccess && work ? (
                  <button
                    onClick={async () => {
                      try {
                        if (await chrome.permissions.request(linkedinAccess))
                          retry((n) => n + 1);
                      } catch {
                        setError(
                          "Reload JobLens from chrome://extensions to enable parallel descriptions.",
                        );
                      }
                    }}
                  >
                    Allow LinkedIn access
                  </button>
                ) : (
                  <button onClick={() => retry((n) => n + 1)}>
                    Retry loading
                  </button>
                )}
              </>
            ) : (
              <>
                <Progress label="Loading job description" />
                <p role="status">
                  Loading description from LinkedIn… This may mark the job
                  viewed.
                </p>
              </>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
