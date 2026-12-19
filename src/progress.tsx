import { useState, useEffect } from "react";
import type { Collector } from "./collector";
export function Progress({
  label,
  done = 0,
  total,
  paused = false,
}: {
  label: string;
  done?: number;
  total?: number;
  paused?: boolean;
}) {
  const percent = total
    ? Math.min(100, Math.floor((100 * done) / total))
    : undefined;
  const caption =
    percent === undefined
      ? undefined
      : done.toLocaleString() +
        " / " +
        total!.toLocaleString() +
        " · " +
        percent +
        "%";
  return (
    <div className={"progress" + (paused ? " paused" : "")}>
      <div
        className="track"
        role="progressbar"
        aria-label={label}
        aria-valuenow={percent}
        aria-valuetext={caption}
      >
        <div
          className={percent === undefined ? "sweep" : "fill"}
          style={percent === undefined ? undefined : { width: percent + "%" }}
        />
      </div>
      {caption && <b>{caption}</b>}
    </div>
  );
}

export function Estimate({ work }: { work: Collector }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (work.paused || work.stopped) return;
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [work, work.paused, work.stopped]);
  const left = work.remainingSeconds();
  if (work.stopped) return null;
  const duration =
    left && left >= 60
      ? Math.floor(left / 60) + "m " + (left % 60) + "s"
      : left + "s";
  return (
    <small className="eta">
      {work.paused ? "Paused · " : ""}
      {left
        ? "About " + duration + " remaining"
        : !work.pages
          ? "Estimating time remaining…"
          : !work.progressTotal
            ? "Time remaining unknown · no reliable total"
            : "Finishing…"}
    </small>
  );
}
