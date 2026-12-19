# JobLens

A local Manifest V3 extension that gathers LinkedIn Jobs results into one searchable dashboard. React, TypeScript, Vite and Dexie. No account, server, telemetry, or external export service.

## Install in Chrome

1. Unzip a release or run `npm ci` and `npm run build` from source. Open `chrome://extensions`, turn on **Developer mode**, select **Load unpacked**, and choose this project's **dist** directory (the one containing manifest.json).
2. Pin JobLens if desired. Sign in to LinkedIn, run a Jobs search and choose your filters. Use the English UI at www.linkedin.com/jobs/search/ or /jobs/search-results/.
3. Click the extension on that results tab. A full-page dashboard opens with the source query and URL filter values. Click the extension on another search to bind a dashboard to that tab.

## Collect

The progress bar counts processed result cards against LinkedIn’s reported total, starting at the selected page. The countdown starts after the first page when a total is available. It initially assumes 20 seconds per remaining page, then uses observed page times and excludes pauses. Repeated cards count toward progress while the job count stays unique. An animated bar indicates loading when a reliable total is unavailable or when opening an uncached description.

JobLens stops on a LinkedIn no-results message, a page that fails to advance, or a page with no additional job IDs in this run. Blank pages get eight seconds to load. Dashboard filters and previous searches do not stop pagination. Already saved pages remain available.

- **Start** creates a new collection once a page is saved. Starting from page 1 is enabled by default. On later pages this reloads the search without its pagination, selected listing and associated tracking fields. Turn it off to start at your current page. JobLens uses LinkedIn's own Next button, checks for changed filters and accumulates rows by ID across pages. It moves the source tab through results. Keep both tabs open, avoid changing the search and disable other job-hiding extensions if results look incomplete.
- Collection reads the description already visible in the selected panel when its ID matches. It never clicks through every listing. Click a row to request its description. This may mark it viewed.
- **Pause**, **Resume** and **Stop** act at checkpoints. An in-flight operation or wait may finish first. Previously committed pages remain available. Closing or reloading the dashboard ends the loop. After stopping, use Start for a fresh run or add pages manually to extend the last run.
- **Add current page** saves currently rendered results without scrolling, clicking or advancing. Scroll the results pane yourself to load more cards, change pages yourself and repeat. It appends to the latest collection, even for a different query. Progress for each manual action covers that action alone.
- Automatic collection waits at least 10 seconds before Next and another 3 seconds after it. Temporary job tabs open at least 9 seconds apart. Restrictions, sign-in redirects, CAPTCHA indicators, detected rate limits, ambiguous detail navigation and repeated pages stop collection. No challenge solving, background API calls or automatic retries of blocked requests. If access is restricted, leave collection stopped.

## Job descriptions, logos and Grok Bot

Click a job row or title to read its description. Saved descriptions appear immediately. JobLens checks the open search panel first. If it shows another job, choose **Allow LinkedIn access** on first use. This optional permission covers www.linkedin.com and lets JobLens open one inactive job tab at a time so the search keeps paging. Lookups are spaced at least nine seconds apart. The temporary tab closes after reading unless you activate it, navigate away or encounter a restriction. Revoke access through Chrome's extension settings. When idle, JobLens can select a card already present in the original tab. If the search is empty, the card is on another page, or its panel fails to load, JobLens requests the direct listing instead of restoring a potentially stale page offset. This fallback needs the same optional LinkedIn permission. Use the arrow beside the title to open LinkedIn. Results from a different search, expired listings or delayed panels may be unavailable. JobLens expands recognized More controls in the job description and waits for the expanded text. Reopening an older preview ending in “… more” or clipped at the previous 20,000-character limit requests a fresh copy. If expansion fails, the saved preview remains available and the listing link opens LinkedIn.

**Posted within** includes rolling 4-hour and 6-hour windows that refresh every minute. These use LinkedIn posting times, which may be rounded. Jobs without known dates are excluded from time windows.

Company logos load lazily from LinkedIn's media CDN with no referrer. Older jobs need another collection to pick up logos. Missing or expired images fall back to company initials. Logo URLs and internal page offsets are excluded from exports.

### Troubleshooting Chrome permissions

If Chrome reports “Only permissions specified in the manifest may be requested”, finish collection, open chrome://extensions and click the circular Reload icon on JobLens. Reopen the dashboard from the LinkedIn tab. Refreshing just the dashboard can leave an older manifest active. Keep the same installation to preserve history. Check that Chrome shows version 1.3.1 or later and that you loaded the correct dist folder. The settings screen also offers Reload JobLens when it detects an outdated manifest.

### One-click Apply with Grok

1. Reload the unpacked extension on chrome://extensions after updating. Close old dashboards and reopen JobLens from LinkedIn.
2. Select **Set up Grok** in the header. Enter the webhook URL and copy the matching Webhook key or complete Authorization header directly from the LinkedIn job routine panel into the password field. Select **Save settings** and grant optional access to api2.cursor.sh. Saving makes no webhook request.
3. Click **Apply** on a row or **Apply with Grok** in a job drawer only when you want the routine to start a real application.  If necessary, JobLens first tries to load the description in the original search tab. No request goes out without a title, company, URL and nonempty description. Recognized previews must be refreshed before delivery. LinkedIn can still omit text without a visible expansion control. Review the job before sending.

JobLens posts JSON fields `url`, `title`, `company` and `description` to the configured routine using Bearer authentication. It sends no review notes, history or LinkedIn cookies. Only HTTPS webhook URLs on api2.cursor.sh are accepted. The repository build has no preset URL. To prefill it for a local build, set VITE_WEBHOOK_URL in .env.local. This embeds the URL in dist, so keep that build private. Never put a key in an environment file. When upgrading from 1.2, save both fields again before sending. The key is stored unencrypted in the extension's local IndexedDB, separately from job records and exports. Replace or remove it under **Grok settings**. Removing it does not revoke it at the provider.

**Accepted** means the webhook returned HTTP success. Check Grok for handoff confirmation and the receiving bot’s chat for the application result. Mark the job Applied after confirmation. Accepted IDs and applied jobs are blocked from another direct send. This protection is local to this Chrome profile and exact job ID. Different IDs and manual drafts can still result in duplicates.

**Failed** permits manual retry after fixing the cause. For **Check Grok** or a stale **Sending** after a closed dashboard, verify the routine history before retrying. JobLens never retries automatically. The drawer's **Manual draft fallback** opens Grok Bot with a URL and request for manual sending, independent of webhook delivery tracking.

Tests simulate LinkedIn, Chrome permissions and the webhook. Live authorization, logo availability, on-demand navigation, handoff and downstream application results remain unverified. No real test job was sent.

## Review and export

**Latest search** shows the latest run. **All history** shows every stored ID. Each ID has one record. First seen, last seen, review status and confirmed repost evidence persist in extension IndexedDB. New means first encountered by JobLens in the latest run across all searches, including its manual additions. It does not establish the original publication date. Old runs are not archived as separate snapshots.

- Total counts unique IDs in scope. New, Reposted and Possible duplicates are overlapping subsets. Remaining counts rows after filters. Progress reports repeated IDs merged within the run.
- Reposted requires explicit text. Panel checked means a matching panel showed a time without an explicit repost label. Unverified cards remain visible by default. Select All listings to include confirmed reposts.
- A different ID with matching normalized title, company and location is flagged if descriptions match or one is unavailable. Separate openings can look identical. These candidates stay visible unless you hide possible duplicates. The comparison includes older history.
- Search includes available descriptions. Company and title exclusion lists match comma-separated substrings without regard to case. Filters persist. Reset restores the default filters. Select Dismissed under My status to recover dismissed rows.
- Review statuses are local. Applied does not submit an application. CSV and JSON download the filtered list in sort order, including descriptions where available. Timestamps are Unix milliseconds, with zero for unavailable posting dates. CSV prefixes formula-like values with an apostrophe. Keep exports private. Uninstalling the extension can erase local history.

## Development and verification

Use Node 22 and npm. Run `npm ci`, `npm test` and `npm run build`. Reload JobLens in Chrome after rebuilding and reopen the dashboard from a search.

- src/adapter.ts is the self-contained DOM adapter serialized into the active tab. src/collector.ts controls timing and pagination. classify.ts, duplicates.ts, history.ts and filter.ts handle records. main.tsx and style.css implement the dashboard.
- The activeTab and scripting permissions enable the user-invoked search. Optional LinkedIn host access enables independent description tabs. The action worker opens the dashboard. The dashboard drives collection and stores data. LinkedIn's normal page loads, scrolling and card interactions can generate LinkedIn traffic. The optional Grok permission allows a user-triggered POST to the configured routine.
- Thirty-three Vitest tests use mocked HTML and fake IndexedDB. The build type-checks, bundles, checks manifest and referenced assets, then runs smoke.mjs against the production JavaScript in jsdom with simulated Chrome scripting, locks, timing and IndexedDB. It checks that Next merges two pages, collapses a repeated ID and filters a panel-only repost.
- For a live check, use a small multi-page search. Compare IDs from two pages against a JSON export with All listings selected and optional filters cleared. Confirm progress, pause/resume, then revisit an ID after restarting Chrome to check first-seen and status retention.

## Compatibility limits

The signed-in AI search DOM was inspected live before implementation, including componentkey card IDs, duplicate accessible title markup, the results column, Next and a detail-only repost. The classic adapter was tested with mock markup only. The extension was not installed into the user's Chrome profile. Live automatic navigation, detail clicking, restriction handling, browser restarts and download behavior remain unverified.

English labels, URL-based filters, start offsets, standard listing IDs and recognizable result controls are assumed. UI experiments, localized labels, other extensions, missing panel links, virtualized cards, hidden buttons, redirects, slow loads and background tab throttling can cause omissions or early stops. A missing Next control does not prove all pages loaded. Restriction detection relies on visible signals and browser-exposed timing statuses. Silent errors may be missed and unrelated text may trigger a conservative stop. Previously observed rate-limit entries may persist for the life of the page. Relative dates are approximate. Descriptions use available panel text without a fixed character cap. No method here can guarantee that a listing is genuinely new.
