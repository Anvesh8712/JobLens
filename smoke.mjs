import { JSDOM } from "jsdom";
import { indexedDB, IDBKeyRange } from "fake-indexeddb";
import { readFileSync as read } from "node:fs";
import assert from "node:assert/strict";
const html = read("dist/index.html", "utf8");
const dashboard = new JSDOM(html, {
  url: "https://extension.test/index.html?tab=7",
  runScripts: "outside-only",
});
const fixture = read("tests/ai.html", "utf8");
const source = new JSDOM(fixture, {
  url: "https://www.linkedin.com/jobs/search-results/?keywords=test&currentJobId=42",
  runScripts: "outside-only",
});
const w = dashboard.window,
  li = source.window;
li.HTMLElement.prototype.scrollIntoView = () => {};
li.document.querySelector("button").onclick = () => {
  li.history.pushState(null, "", "?keywords=test&start=25");
  li.document.body.innerHTML = fixture
    .split("<button>")[0]
    .replace("ref-42", "ref-55")
    .replaceAll("Engineer", "Designer");
};
w.HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
w.HTMLDialogElement.prototype.close = function () {
  this.open = false;
  this.dispatchEvent(new w.Event("close"));
};
const jobTab = new JSDOM(
  "<h1>Developer</h1><div id='job-details'>Develop products</div>",
  { url: "https://www.linkedin.com/jobs/view/43/", runScripts: "outside-only" },
).window;
const preview = jobTab.document.querySelector("#job-details");
preview.innerHTML = "Develop… <button>more</button>";
preview.querySelector("button").onclick = () => {
  preview.textContent = "Develop products";
};
let opened = 0,
  removed = 0;
const manifest = JSON.parse(read("dist/manifest.json", "utf8"));
let stale = true,
  requested = 0,
  reloaded = false;
Object.assign(w, {
  indexedDB,
  IDBKeyRange,
  structuredClone,
  chrome: {
    runtime: {
      getManifest: () => (stale ? { manifest_version: 3 } : manifest),
      reload: () => {
        reloaded = true;
      },
    },
    permissions: {
      request: async ({ origins }) => {
        requested++;
        assert.deepEqual([...origins], ["https://api2.cursor.sh/*"]);
        assert.ok(manifest.optional_host_permissions.includes(origins[0]));
        return true;
      },
      contains: async () => true,
    },
    tabs: {
      create: async ({ active, url }) => {
        assert.equal(active, false);
        assert.equal(url, jobTab.location.href);
        opened++;
        return { id: 83 };
      },
      get: async () => ({
        active: false,
        url: jobTab.location.href,
        status: "complete",
      }),
      remove: async (id) => {
        assert.equal(id, 83);
        removed++;
      },
    },
    scripting: {
      executeScript: async ({ func, args, target }) => [
        {
          result: (target.tabId === 83 ? jobTab : li).eval(
            "(" + func.toString() + ")",
          )(...args),
        },
      ],
    },
  },
});
w.navigator.locks = { request: async (name, opts, callback) => callback({}) };
const timer = w.setTimeout.bind(w);
w.setTimeout = (fn, ms, ...args) =>
  timer(fn, ms === 10000 ? 500 : Math.min(ms, 10), ...args);
w.eval(read("dist/" + html.match(/src="([^"]+\.js)"/)[1], "utf8"));
async function until(check) {
  for (let i = 0; i < 150; i++) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw Error(w.document.body.textContent.slice(-800));
}
await until(() => w.document.querySelector(".primary"));
li.document.body.insertAdjacentHTML("afterbegin", "<p>4 results</p>");
let sawEta = false;
const progressValues = [];
const observer = new w.MutationObserver(() => {
  const bar = w.document.querySelector(".source [role=progressbar]");
  if (w.document.querySelector(".eta")?.textContent.includes("s remaining"))
    sawEta = true;
  if (bar) progressValues.push(bar.getAttribute("aria-valuenow"));
});
observer.observe(w.document.body, {
  childList: true,
  attributes: true,
  subtree: true,
});
w.document.querySelector(".primary").click();
await until(
  () =>
    w.document.querySelector("tbody .jobTitle")?.textContent === "Developer",
);
assert.equal(opened, 0);
w.document.querySelector("tbody .jobTitle").click();
await until(
  () =>
    w.document.querySelector("dialog .description")?.textContent ===
    "Develop products",
);
assert.ok(w.document.querySelector(".source [role=progressbar]"));
assert.deepEqual([opened, removed], [1, 1]);
assert.equal(li.location.search, "?keywords=test&currentJobId=42");
w.document.querySelector("dialog[open]").close();

console.log(
  "Verified click-only background lookup while the search is running",
);
await until(() => w.document.body.textContent.includes("2 pages · 3 jobs"));
observer.disconnect();
assert.ok(progressValues.includes("50"));
assert.ok(sawEta);
assert.equal(w.document.querySelector(".source [role=progressbar]"), null);
console.log("Verified live progress and removal after completion");
assert.deepEqual(
  [...w.document.querySelectorAll("tbody .jobTitle")]
    .map((a) => a.textContent)
    .sort(),
  ["Designer", "Developer"],
);
console.log(
  "Bundled dashboard passed two-page smoke test with serialized adapter, repeated ID and hidden repost",
);
const sent = [];
w.fetch = async (url, options) => {
  sent.push({ url, options });
  return { ok: true, status: 202 };
};
w.document.querySelector("header button").click();
await until(
  () =>
    w.document.querySelector(".setup .primary").textContent ===
    "Reload JobLens",
);
w.document.querySelector(".setup .primary").click();
assert.equal(reloaded, true);
assert.equal(requested, 0);
w.document.querySelector(".setup").close();
stale = false;
w.document.querySelector("header button").click();
await until(
  () =>
    w.document.querySelector(".setup .primary").textContent === "Save settings",
);
console.log("Verified stale manifest recovery and packaged host permission");
const example =
  "https://api2.cursor.sh/automations/webhook/00000000-0000-4000-8000-000000000000";
w.document.querySelector(".setup input[type=url]").value = example;
w.document.querySelector(".setup input[type=password]").value =
  '"Authorization: Bearer mock-test-key"';
w.document.querySelector(".setup .primary").click();
await until(
  () =>
    w.document.querySelector("header button").textContent === "Grok settings",
);
assert.equal(requested, 1);
assert.equal(sent.length, 0);
assert.equal(w.document.querySelectorAll("tbody .share").length, 2);
assert.equal(w.document.querySelectorAll("tbody img.logo").length, 1);
const period = w.document.querySelector('select[aria-label="days"]');
for (const value of ["4 hours", "6 hours", "Any time"]) {
  period.value = value;
  period.dispatchEvent(new w.Event("change", { bubbles: true }));
  await until(
    () =>
      w.document.querySelectorAll("tbody tr").length ===
      (value === "Any time" ? 2 : 1),
  );
}
const row = w.document.querySelector("tbody tr");
row.querySelector("select").click();
const link = row.querySelector("a");
link.addEventListener("click", (e) => e.preventDefault());
link.click();
await new Promise((resolve) => setTimeout(resolve, 20));
assert.equal(w.document.querySelector("dialog[open]"), null);
li.history.pushState(null, "", "?keywords=test&start=350&currentJobId=55");
li.document.body.innerHTML = "<p>242 results</p><h2>No results found</h2>";
jobTab.history.pushState(null, "", "/jobs/view/55/");
jobTab.document.body.innerHTML =
  "<section><div><h2>About the job</h2></div><p>Design tools</p></section>";
row.querySelector("td:nth-child(2)").click();
await until(() => w.document.querySelector("dialog[open] .description"));
assert.match(
  w.document.querySelector("dialog .description").textContent,
  /Design tools/,
);
assert.equal(sent.length, 0);
console.log(
  "Verified rolling filters, independent controls and automatic row description",
);
assert.deepEqual([opened, removed], [2, 2]);
assert.equal(li.location.search, "?keywords=test&start=350&currentJobId=55");
jobTab.close();
console.log("Verified idle lookup from an empty stale search page");
console.log("Verified dashboard logo, share buttons and description drawer");
w.document
  .querySelector("dialog:not(.setup)")
  .dispatchEvent(new w.Event("close"));
await until(() => !w.document.querySelector("dialog:not(.setup)"));
const filter = w.document.querySelector('select[aria-label="repost"]');
filter.value = "All listings";
filter.dispatchEvent(new w.Event("change", { bubbles: true }));
await until(() => w.document.querySelectorAll(".jobTitle").length === 3);
Array.from(w.document.querySelectorAll(".jobTitle"))
  .find((x) => x.textContent === "Engineer")
  .click();
await until(() => w.document.querySelector("dialog .description"));
assert.match(
  w.document.querySelector("dialog .description").textContent,
  /Build tools/,
);
console.log("Verified saved description in production drawer");
w.document.querySelector("dialog[open] .delivery button").click();
await until(
  () =>
    w.document.querySelector("dialog[open] .delivery button").textContent ===
    "Accepted",
);
assert.equal(sent.length, 1);
assert.equal(sent[0].url, example);
assert.equal(sent[0].options.headers.Authorization, "Bearer mock-test-key");
assert.equal(JSON.parse(sent[0].options.body).title, "Engineer");
assert.equal(
  w.document.querySelector("dialog[open] .delivery button").disabled,
  true,
);
console.log("Verified local key setup, mocked webhook and accepted state");
w.document.querySelector("dialog[open]").close();
li.history.replaceState(null, "", "?keywords=test");
li.document.body.innerHTML = "<h2>No results found</h2>";
w.document.querySelector(".source .primary").click();
await until(
  () =>
    w.document.body.textContent.includes("Stopped · No jobs found") &&
    w.document.querySelector("center h2")?.textContent === "No jobs found",
);
assert.equal(w.document.querySelectorAll("tbody tr").length, 0);
assert.ok(w.document.querySelector(".source .primary"));
console.log("Verified automatic stop and empty latest search");
w.close();
li.close();
