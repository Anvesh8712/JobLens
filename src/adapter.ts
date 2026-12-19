// Serialized by chrome.scripting. All runtime dependencies must be inside this function.
export function inspect(action: string, expected: string, page: string) {
  const url = new URL(location.href);
  const standalone =
    action === "view" &&
    /^\d+$/.test(page) &&
    new RegExp("^/jobs/view/(?:[^/]*-)?" + page + "/?$").test(url.pathname);
  if (action === "view" && !standalone)
    return { error: "Unexpected job URL. Collection stopped." };
  const offset = url.searchParams.get("start") || "0";
  if (
    url.origin !== "https://www.linkedin.com" ||
    (!standalone && !/^\/jobs\/search(-results)?\/?$/.test(url.pathname))
  )
    return { error: "Open a LinkedIn Jobs search and click JobLens there." };
  for (const key of [
    "start",
    "currentJobId",
    "trackingId",
    "refId",
    "eBP",
    "origin",
  ])
    url.searchParams.delete(key);
  url.searchParams.sort();
  const key = url.pathname + url.search;
  if (expected && expected !== key)
    return { error: "Search filters changed. Start again." };
  const all = (s: string, e: ParentNode = document) =>
    Array.from(e.querySelectorAll<HTMLElement>(s));
  const txt = (e?: Element | null) =>
    e?.textContent?.replace(/\s+/g, " ").trim() || "";
  if (
    /too many requests|rate limit exceeded|access denied|temporarily restricted|security verification|verify (you are|your identity)|unusual activity|quick security check|\b429 too many|captcha|request limit reached|automated activity|commercial use limit/i.test(
      document.body.innerText || document.body.textContent || "",
    ) ||
    document.querySelector(
      'iframe[src*="captcha"],form[action*="checkpoint"],input[type=password]',
    ) ||
    performance.getEntriesByType?.("resource").some((entry) => {
      const resource = entry as PerformanceResourceTiming;
      return (
        ["fetch", "xmlhttprequest"].includes(resource.initiatorType) &&
        resource.name.startsWith(url.origin + "/") &&
        [429, 999].includes(resource.responseStatus)
      );
    }) ||
    [401, 403, 429, 999].includes(
      (
        performance.getEntriesByType?.(
          "navigation",
        )[0] as PerformanceNavigationTiming
      )?.responseStatus,
    )
  )
    return {
      error: "Access restriction or verification detected. Collection stopped.",
    };
  const count = all(
    '.jobs-search-results-list__subtitle,.jobs-search-results-list__text,h1,h2,[role="status"],p,span',
  ).find(
    (el) => el.childElementCount < 3 && /^([\d,]+) results?$/i.test(txt(el)),
  );
  const total = count ? parseInt(txt(count).replaceAll(",", "")) : undefined;
  const empty = all(
    'h1,h2,h3,[role="status"],.jobs-search-no-results-banner,[componentkey="SearchResultsMainContent"] p',
  ).some(
    (el) =>
      !el.closest(
        '[componentkey^="job-card-component-ref-"],.job-card-container',
      ) &&
      /^(?:0 (?:jobs|results)|no (?:matching )?(?:jobs|results)(?: found| match(?:ed)? your search| for .+)?|we (?:couldn.t|could not) find (?:any )?(?:jobs|results).*)[.!]?$/i.test(
        txt(el),
      ),
  );
  const roots = all(
    '[componentkey^="job-card-component-ref-"],li[data-occludable-job-id], [data-job-id], .job-card-container, .jobs-search-results__list-item',
  );
  const cards = new Map<string, HTMLElement>();
  const rows = [];
  for (const root of roots) {
    const link = root.querySelector('a[href*="/jobs/view/"]');
    const id =
      root.getAttribute("componentkey")?.match(/-(\d+)$/)?.[1] ||
      root.dataset.occludableJobId ||
      root.dataset.jobId ||
      link?.getAttribute("href")?.match(/view\/(?:[^/?]*-)?(\d+)/)?.[1];
    if (!id || !/^\d+$/.test(id) || cards.has(id)) continue;
    const ai = root.hasAttribute("componentkey");
    const p = all("p", root);
    const title = txt(
      ai
        ? p[0]?.querySelector("[aria-hidden=true]") || p[0]
        : link?.querySelector("strong,[aria-hidden=true]") ||
            link ||
            root.querySelector(".job-card-list__title"),
    ).replace(/\s*\(Verified job\)$/i, "");
    if (!title) continue;
    cards.set(id, root);
    const company = txt(
      ai
        ? p[1]
        : root.querySelector(
            ".artdeco-entity-lockup__subtitle,.job-card-container__primary-description,.job-card-container__company-name",
          ),
    );
    const locationName = txt(
      ai
        ? p[2]
        : root.querySelector(
            ".artdeco-entity-lockup__caption,.job-card-container__metadata-item",
          ),
    );
    const meta = all(
      'time,li,.job-card-container__footer-item,[aria-label*="eposted"]',
      root,
    );
    const labels = (ai ? p.slice(3) : meta)
      .map(
        (x) =>
          (x.innerText || txt(x)) + " " + (x.getAttribute("aria-label") || ""),
      )
      .join(" ");
    const logo =
      Array.from(root.querySelectorAll("img"))
        .flatMap((img) => [
          img.currentSrc,
          img.src,
          img.getAttribute("data-delayed-url") || "",
        ])
        .find((src) =>
          /^https:\/\/(?:media(?:-exp\d+)?|media-exp\d+-licdn)\.licdn\.com\/[^?#]*company[-_]logo/i.test(
            src,
          ),
        ) || "";
    rows.push({
      logo,
      id,
      title,
      company,
      location: locationName,
      labels,
      date: root.querySelector("time")?.getAttribute("datetime") || "",
    });
  }
  const panel = all('a[href*="/jobs/view/"]').find(
    (a) =>
      !roots.some((r) => r.contains(a)) &&
      a.getAttribute("href")?.match(/view\/(?:[^/?]*-)?(\d+)/)?.[1] ===
        new URL(location.href).searchParams.get("currentJobId"),
  );
  const about = all("h2").find((h) => txt(h) === "About the job");
  const top =
    panel?.closest<HTMLElement>(
      ".job-details-jobs-unified-top-card,.jobs-unified-top-card",
    ) || panel?.parentElement?.parentElement?.parentElement;
  const body =
    document.querySelector<HTMLElement>(
      "#job-details,.jobs-description-content__text",
    ) || about?.parentElement?.parentElement;
  // Do not operate on unrelated menus, company cards or application controls.
  const expandId = action.match(/^expand:(\d+)$/)?.[1];
  const selected =
    panel && new URL(location.href).searchParams.get("currentJobId");
  const scope =
    body?.closest<HTMLElement>(
      ".jobs-description,.jobs-description__container,.show-more-less-html",
    ) || body;
  const rendered = (body?.innerText || body?.textContent || "").trim();
  const controls = scope
    ? all(
        'button,[role="button"],.inline-show-more-text__button,.show-more-less-html__button,span',
        scope,
      )
    : [];
  const more = controls.find((el) => {
    if (
      el.closest(
        'a,form,[hidden],[aria-hidden="true"],[aria-expanded="true"],[disabled]',
      ) ||
      el.style.display === "none"
    )
      return false;
    const label = txt(el) || el.getAttribute("aria-label") || "";
    if (
      el.matches("span:not([role=button])") &&
      (el.childElementCount || !/(?:…|\.{3})\s*more$/i.test(rendered))
    )
      return false;
    return (
      /^(?:(?:…|\.{3})\s*)?(?:(?:see|show)\s+)?more(?: (?:of the )?job description)?$/i.test(
        label,
      ) &&
      getComputedStyle(el).display !== "none" &&
      getComputedStyle(el).visibility !== "hidden"
    );
  });
  const collapsed =
    !!more || /(?:…|\.{3})\s*(?:(?:show|see)\s+)?more\s*$/i.test(rendered);
  if (
    more &&
    (standalone || (expandId && selected === expandId && page === offset)) &&
    more.dataset.joblensExpanded !== (standalone ? page : expandId)
  ) {
    more.dataset.joblensExpanded = standalone ? page : expandId;
    more.click();
  }
  // Wait for the next DOM read after expanding, including async renders.
  const description = collapsed
    ? ""
    : rendered
        .replace(/^About the job\s*/i, "")
        .replace(/(?:\s*…)?\s*(?:show|see) less\s*$/i, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
  if (standalone) {
    const header =
      document.querySelector<HTMLElement>(
        ".job-details-jobs-unified-top-card,.jobs-unified-top-card",
      ) || document.querySelector("h1")?.parentElement?.parentElement;
    return {
      key,
      offset,
      empty: false,
      total: undefined,
      rows: [],
      detail: {
        id: page,
        description,
        collapsed,
        labels: (header?.innerText || txt(header)).slice(0, 450),
      },
      slots: 0,
      next: false,
      query: "",
    };
  }
  const detail = panel
    ? {
        id: new URL(location.href).searchParams.get("currentJobId")!,
        labels: (top?.innerText || txt(top)).slice(0, 450),
        description,
        collapsed,
      }
    : undefined;
  const next = all(
    '[componentkey="SearchResultsMainContent"] button,.jobs-search-results-list__pagination button,.artdeco-pagination button,button.jobs-search-pagination__button--next,button[aria-label="View next page"]',
  ).find(
    (b) =>
      /^(next( page)?|view next page)$/i.test(
        b.getAttribute("aria-label") || txt(b),
      ) && !b.matches(":disabled,[aria-disabled=true]"),
  );
  if (action && page !== offset)
    return { error: "Page changed during collection." };
  if (action === "first") {
    const first = new URL(location.href);
    for (const name of ["start", "currentJobId", "trackingId", "refId", "eBP"])
      first.searchParams.delete(name);
    location.assign(first.href);
  } else if (action === "next") {
    if (!next) return { error: "Next page unavailable." };
    next.click();
  } else if (action.startsWith("scroll")) {
    const nodes = all(
      '[componentkey="SearchResultsMainContent"] > *,li[data-occludable-job-id],.jobs-search-results__list-item',
    );
    const last = nodes[Math.min(Number(action.slice(6)), nodes.length - 1)];
    if (last) last.scrollIntoView({ block: "end" });
  } else if (action && !expandId) {
    const card = cards.get(action);
    const button = card?.querySelector<HTMLElement>(
      '[role=button],a[href*="/jobs/view/"]',
    );
    if (
      button &&
      (!button.matches("a") || button.closest("li,.job-card-container"))
    )
      button.click();
    else return { error: "Cannot open job details. Try manual collection." };
  }
  return {
    key,
    offset,
    empty,
    total,
    rows,
    detail,
    slots: all(
      '[componentkey="SearchResultsMainContent"] > *,li[data-occludable-job-id],.jobs-search-results__list-item',
    ).length,
    next: !!next,
    query: url.searchParams.get("keywords") || "LinkedIn Jobs",
  };
}
export type Snapshot = Extract<ReturnType<typeof inspect>, { rows: unknown }>;
