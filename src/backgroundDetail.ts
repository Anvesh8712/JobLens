import { inspect, type Snapshot } from "./adapter";
import { read, wait, type Collector } from "./collector";

export const linkedinAccess = { origins: ["https://www.linkedin.com/*"] };
export const needAccess =
  "The search panel has no matching description. Allow LinkedIn access to read this listing in a temporary tab.";
let nextOpen = 0;
export async function backgroundDetail(
  id: string,
  work: Collector,
  signal: AbortSignal,
  scan = read,
  sleep = wait,
): Promise<Snapshot> {
  if (!/^\d+$/.test(id)) throw Error("Invalid job ID");
  const stop = (message: string): never => {
    work.block(message);
    throw Error(message);
  };
  const current = await scan().catch((e) => {
    if (/restriction|verification/i.test(String(e))) stop(String(e));
    throw e;
  });
  if (current.detail?.id === id && current.detail.description) return current;
  if (current.detail?.id === id && current.detail.collapsed) {
    await scan("expand:" + id, current.key, current.offset);
    await sleep(800);
    signal.throwIfAborted();
    const updated = await scan();
    if (updated.detail?.id === id && updated.detail.description) return updated;
  }
  return directDetail(id, signal, sleep, work);
}
export async function directDetail(
  id: string,
  signal: AbortSignal,
  sleep = wait,
  work?: Collector,
): Promise<Snapshot> {
  if (!/^\d+$/.test(id)) throw Error("Invalid job ID");
  let blocked = false;
  const stop = (message: string): never => {
    blocked = true;
    work?.block(message);
    throw Error(message);
  };
  if (!globalThis.chrome?.permissions)
    throw Error("No matching description. Reopen JobLens from LinkedIn.");
  if (!(await chrome.permissions.contains(linkedinAccess)))
    throw Error(needAccess);
  if (nextOpen > Date.now()) await sleep(nextOpen - Date.now());
  signal.throwIfAborted();
  if (work?.stopped) throw Error("Collection stopped.");
  const url = "https://www.linkedin.com/jobs/view/" + id + "/";
  nextOpen = Date.now() + 9000;
  const tabId = (await chrome.tabs.create({ active: false, url })).id;
  if (!tabId) throw Error("Could not open LinkedIn.");
  const matches = (tab: chrome.tabs.Tab) =>
    !!tab.url &&
    new RegExp(
      "^https://www\\.linkedin\\.com/jobs/view/(?:[^/?#]*-)?" +
        id +
        "/?(?:[?#]|$)",
    ).test(tab.url);
  try {
    for (let attempt = 0; attempt < 15; attempt++) {
      await sleep(1000);
      signal.throwIfAborted();
      const tab = await chrome.tabs.get(tabId);
      if (!matches(tab) && tab.status !== "complete") continue;
      if (!matches(tab))
        return stop("LinkedIn redirected the job tab. Collection stopped.");
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId },
        func: inspect,
        args: ["view", "", id],
      });
      if (result?.error !== undefined) return stop(result.error);
      if (result?.detail?.id === id && result.detail.description) return result;
    }
    throw Error(
      "LinkedIn did not display this description. Try the listing link.",
    );
  } finally {
    const tab = await chrome.tabs.get(tabId).catch(() => undefined);
    if (
      tab &&
      !tab.active &&
      !tab.pendingUrl &&
      matches(tab) &&
      !blocked &&
      !work?.restriction
    )
      await chrome.tabs.remove(tabId).catch(() => {});
  }
}
