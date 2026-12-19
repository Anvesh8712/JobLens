import { needsDescription } from "./description";
import { Progress } from "./progress";
import { useEffect, useRef, useState } from "react";
import { X, ExternalLink } from "lucide-react";
import type { Snapshot } from "./adapter";
import type { Job } from "./classify";
import {
  backgroundDetail,
  directDetail,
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
export async function loadDescription(
  job: Job,
  scan = read,
  sleep = wait,
  signal = new AbortController().signal,
) {
  async function direct() {
    const result = await directDetail(job.id, signal, sleep);
    signal.throwIfAborted();
    if (!result.detail?.description || result.detail.id !== job.id)
      throw Error("No matching description on LinkedIn.");
    await storeDetail(job, result.detail);
  }
  const initial = await scan().catch((e) => {
    if (/no tab with id/i.test(String(e))) return null;
    throw e;
  });
  // Search offsets go stale when postings expire or rankings change.
  if (!initial) return direct();
  if (initial.detail?.id === job.id && initial.detail.description)
    return storeDetail(job, initial.detail);
  if (
    initial.empty ||
    (initial.detail?.id !== job.id &&
      !initial.rows.some((r) => r.id === job.id))
  )
    return direct();
  if (initial.detail?.id !== job.id) {
    await scan(job.id, initial.key, initial.offset);
    await sleep(2500);
  }
  for (let i = 0; i < 7; i++) {
    if (i) await sleep(1000);
    const current = await scan("expand:" + job.id, initial.key, initial.offset);
    if (current.detail?.id === job.id && current.detail.description)
      return storeDetail(job, current.detail);
    if (current.empty) break;
  }
  return direct();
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
  await jobs.update(job.id, { description, repost, descriptionComplete: true });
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
    if (!needsDescription(job.description, job.descriptionComplete)) return;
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
          if (
            !latest ||
            !needsDescription(latest.description, latest.descriptionComplete) ||
            signal.aborted
          )
            return;
          if (collector) {
            const result = await backgroundDetail(job.id, collector, signal);
            if (result.detail && !signal.aborted)
              await storeDetail(latest, result.detail);
            return;
          }
          await loadDescription(
            latest,
            async (...args) => {
              signal.throwIfAborted();
              return read(...args);
            },
            wait,
            signal,
          );
        },
      )
      .catch((e) => {
        if (!signal.aborted)
          setError(e instanceof Error ? e.message : String(e));
      });
    return () => controller.abort();
  }, [job.id, job.description, job.descriptionComplete, attempt]);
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
        {!needsDescription(job.description, job.descriptionComplete) ? (
          <div className="description">{job.description}</div>
        ) : (
          <>
            {job.description && (
              <details>
                <summary>Saved preview</summary>
                <div className="description">{job.description}</div>
              </details>
            )}
            {error ? (
              <>
                <p role="alert">{error}</p>
                {error === needAccess ? (
                  <button
                    onClick={async () => {
                      try {
                        if (await chrome.permissions.request(linkedinAccess))
                          retry((n) => n + 1);
                      } catch {
                        setError(
                          "Reload JobLens from chrome://extensions to enable direct descriptions.",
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
