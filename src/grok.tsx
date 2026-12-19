import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { liveQuery } from "dexie";
import { Send, X } from "lucide-react";
import {
  settings,
  deliveries,
  permission,
  parseKey,
  parseEndpoint,
  sendJob,
  type Delivery,
} from "./webhook";
import type { Job } from "./classify";

const Grok = createContext({
  ready: false,
  open: () => {},
  records: new Map<string, Delivery>(),
});
export function GrokProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false),
    [records, setRecords] = useState(new Map<string, Delivery>()),
    [error, setError] = useState("");
  const [savedUrl, setUrl] = useState("");
  const address = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null),
    input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const a = liveQuery(async () => {
      const [key, url] = await settings.bulkGet(["key", "endpoint"]);
      return { configured: !!key && !!url, url: url || "" };
    }).subscribe(({ configured, url }) => {
      setReady(configured);
      setUrl(url);
    });
    const b = liveQuery(() => deliveries.toArray()).subscribe((rows) =>
      setRecords(new Map(rows.map((r) => [r.id, r]))),
    );
    return () => {
      a.unsubscribe();
      b.unsubscribe();
    };
  }, []);
  const reloadMessage =
    "Chrome needs to reload JobLens to enable this permission. Finish any active collection first. After reloading, reopen JobLens from LinkedIn and paste the key again.";
  function needsReload() {
    return !chrome.runtime
      .getManifest()
      .optional_host_permissions?.includes(permission.origins[0]);
  }
  function open() {
    setError(needsReload() ? reloadMessage : "");
    address.current!.value = savedUrl || import.meta.env.VITE_WEBHOOK_URL || "";
    dialog.current?.showModal();
  }
  async function save() {
    try {
      if (needsReload()) throw Error(reloadMessage);
      const url = parseEndpoint(address.current!.value);
      const key = parseKey(input.current!.value);
      if (!(await chrome.permissions.request(permission)))
        throw Error("Allow access to api2.cursor.sh to enable sending.");
      await settings.bulkPut([key, url], ["key", "endpoint"]);
      dialog.current?.close();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Could not save key.";
      setError(
        /permissions specified in the manifest/i.test(message)
          ? reloadMessage
          : message,
      );
    }
  }
  return (
    <Grok.Provider value={{ ready, open, records }}>
      {children}
      <dialog
        className="setup"
        ref={dialog}
        aria-label="Grok settings"
        onClose={() => {
          input.current!.value = "";
        }}
      >
        <div className="drawer">
          <div className="line">
            <h2>Grok settings</h2>
            <button
              aria-label="Close settings"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </div>
          <b>LinkedIn job webhook · api2.cursor.sh</b>
          <p>
            Apply sends the job URL, title, company and description to your
            configured routine. This can start a real application. Missing
            descriptions are loaded from your LinkedIn tab and may mark the job
            viewed.
          </p>
          <label>
            Webhook URL
            <input
              ref={address}
              type="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="https://api2.cursor.sh/automations/webhook/…"
            />
          </label>
          <label>
            Webhook key or Authorization header
            <input
              type="password"
              ref={input}
              autoComplete="off"
              spellCheck={false}
              placeholder={
                ready
                  ? "Saved · paste to replace"
                  : "Paste from your routine panel"
              }
            />
          </label>
          <small>
            Saved locally in this Chrome profile, unencrypted. Saving won’t send
            a test job.
          </small>
          <div className="actions">
            {error === reloadMessage ? (
              <button
                className="primary"
                onClick={() => chrome.runtime.reload()}
              >
                Reload JobLens
              </button>
            ) : (
              <button className="primary" onClick={save}>
                Save settings
              </button>
            )}
            {ready && (
              <button
                onClick={async () => {
                  await settings.bulkDelete(["key", "endpoint"]);
                  await chrome.permissions.remove(permission);
                  dialog.current?.close();
                }}
              >
                Disconnect
              </button>
            )}
          </div>
          {error && <p role="alert">{error}</p>}
        </div>
      </dialog>
    </Grok.Provider>
  );
}
export function GrokSettings() {
  const { ready, open } = useContext(Grok);
  return (
    <button onClick={open}>{ready ? "Grok settings" : "Set up Grok"}</button>
  );
}
export function Apply({
  job,
  full,
  load,
}: {
  job: Job;
  full: boolean;
  load: (job: Job) => Promise<void>;
}) {
  const { ready, open, records } = useContext(Grok);
  const record = records.get(job.id);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const applied = job.status === "Applied" || job.applied;
  const uncertain =
    record?.state === "Check Grok" || record?.state === "Sending";
  async function submit() {
    if (!ready) {
      open();
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (!(await chrome.permissions.contains(permission))) {
        open();
        return;
      }
      await navigator.locks.request(
        "joblens-send-" + job.id,
        { ifAvailable: true },
        async (lock) => {
          if (!lock) throw Error("Already sending in another window.");
          const latest = await deliveries.get(job.id);
          const retry =
            latest?.state === "Sending" || latest?.state === "Check Grok";
          if (
            retry &&
            !confirm(
              "Delivery is uncertain. Check Grok first. Retry only if the routine did not receive this job. Send again?",
            )
          )
            return;
          await sendJob(
            job.id,
            async (j) => {
              await navigator.locks.request(
                "joblens",
                { ifAvailable: true },
                async (source) => {
                  if (!source)
                    throw Error(
                      "Wait for collection to finish, then try again.",
                    );
                  await load(j);
                },
              );
            },
            fetch,
            retry,
          );
        },
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Unable to send. Check Grok before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }
  const label = busy
    ? "Sending…"
    : record?.state === "Accepted"
      ? "Accepted"
      : applied
        ? "Applied"
        : uncertain
          ? record?.state
          : record?.state === "Failed"
            ? "Retry"
            : !ready
              ? "Set up"
              : full
                ? "Apply with Grok"
                : "Apply";
  return (
    <div className="delivery">
      <button
        className={full ? "primary" : "share"}
        disabled={busy || applied || record?.state === "Accepted"}
        onClick={submit}
        title={record?.message || "Send job to your Grok Bot routine"}
      >
        <Send />
        {label}
      </button>
      {error ? (
        <small role="alert">{error}</small>
      ) : (
        record &&
        (full ||
          record.state === "Failed" ||
          record.state === "Check Grok") && <small>{record.message}</small>
      )}
    </div>
  );
}
