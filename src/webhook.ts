import { needsDescription } from "./description";
import Dexie from "dexie";
import type { Job } from "./classify";
import { jobs } from "./history";

export const permission = { origins: ["https://api2.cursor.sh/*"] };
export function parseEndpoint(input: string) {
  const url = input.trim().replace(/\/$/, "");
  if (
    !/^https:\/\/api2\.cursor\.sh\/automations\/webhook\/[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}$/.test(
      url,
    )
  )
    throw Error(
      "Paste the full https://api2.cursor.sh/automations/webhook/ URL from your routine.",
    );
  return url;
}
const db = new Dexie("JobLensDelivery");
db.version(1).stores({ settings: "", deliveries: "id" });
export const settings = db.table<string, string>("settings");
export type Delivery = {
  id: string;
  state: "Sending" | "Accepted" | "Failed" | "Check Grok";
  message: string;
};
export const deliveries = db.table<Delivery, string>("deliveries");

export function parseKey(value: string) {
  const raw = value
    .trim()
    .replace(/^"(.*)"$|^'(.*)'$|^“(.*)”$/, "$1$2$3")
    .trim()
    .replace(/^authorization:\s*/i, "")
    .trim();
  const key = raw.replace(/^bearer\s+/i, "");
  if (!/^[A-Za-z0-9._~+/=-]+$/.test(key) || /^bearer$/i.test(key))
    throw Error("Paste a webhook key or the complete Bearer header.");
  return key;
}

export async function sendJob(
  id: string,
  load: (job: Job) => Promise<void>,
  post = fetch,
  allowRetry = false,
) {
  const [key, url] = await settings.bulkGet(["key", "endpoint"]);
  if (!key) throw Error("Save your webhook key in Grok settings first.");
  const endpoint = parseEndpoint(url || "");
  let job = await jobs.get(id);
  if (!job || !/^\d+$/.test(id) || !job.title.trim() || !job.company.trim())
    throw Error("Missing job ID, title or company. Collect this job again.");
  if (job.status === "Applied" || job.applied)
    throw Error("This job is already marked applied.");
  const previous = await deliveries.get(id);
  if (
    previous?.state === "Accepted" ||
    (previous && previous.state !== "Failed" && !allowRetry)
  )
    throw Error("Check the existing delivery before retrying.");
  const record = (state: Delivery["state"], message: string) =>
    deliveries.put({ id, state, message });
  if (needsDescription(job.description, job.descriptionComplete)) {
    await load(job);
    job = await jobs.get(id);
  }
  if (!job || needsDescription(job.description, job.descriptionComplete))
    throw Error("No description available. Nothing sent.");
  const body = JSON.stringify({
    url: "https://www.linkedin.com/jobs/view/" + id + "/",
    title: job.title,
    company: job.company,
    description: job.description,
  });
  await record("Sending", "Waiting for the routine to respond.");
  let response: Response;
  try {
    response = await post(endpoint, {
      method: "POST",
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + key,
      },
      body,
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    await record(
      "Check Grok",
      "Delivery uncertain. Check routine history before retrying.",
    );
    return;
  }
  if (response.ok)
    await record(
      "Accepted",
      "Webhook accepted. Check Grok for handoff and application results.",
    );
  else if (
    response.status >= 400 &&
    response.status < 500 &&
    response.status !== 408
  )
    await record(
      "Failed",
      "HTTP " +
        response.status +
        ". " +
        ([401, 403].includes(response.status)
          ? "Check the key in Grok settings."
          : "Check the routine before retrying."),
    );
  else
    await record(
      "Check Grok",
      "HTTP " + response.status + ". Check routine history before retrying.",
    );
}
