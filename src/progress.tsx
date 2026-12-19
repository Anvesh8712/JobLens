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
