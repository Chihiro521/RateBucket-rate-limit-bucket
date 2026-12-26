# RateBucket

[English](README.md#user-content-readme-en) | [中文](README.md#user-content-readme-zh)

RateBucket is a local-first Chrome extension for checking AI usage and rate-limit signals on Grok, Claude, ChatGPT, Gemini, Kimi, Perplexity, and Muse. It injects a compact floating widget into supported sites so you can see quota windows, reset times, usage meters, and platform-specific limit signals without opening a separate dashboard.

[Website and interactive demo](https://chihiro521.github.io/RateBucket-rate-limit-bucket/) · This README is the project documentation.

This project is an independent personal-use tool. It is not affiliated with OpenAI, Anthropic, xAI, Google, Moonshot AI, Perplexity AI.

## Project Status

RateBucket can be installed from source, and Chrome Web Store submission/update materials are maintained under `chrome-webstore-archive/`.

The source version is v0.2.0. Download published packages from [GitHub Releases](https://github.com/Chihiro521/RateBucket-rate-limit-bucket/releases). See the [v0.2.0 announcement](docs/releases/v0.2.0.md) and [CHANGELOG.md](CHANGELOG.md) for updates.

Before each public Chrome Web Store release or update, review the store listing copy, hosted privacy policy, permissions, screenshots, and bundled visual assets so they match the current extension behavior.

## What It Does

- Shows a floating usage widget on supported AI web apps.
- Shows readings on a compact chip, reset times on hover, and a panel with pinnable and collapsible groups.
- Tracks Grok, Claude, ChatGPT, Gemini, Kimi, Perplexity, and Muse usage signals through platform-specific normalizers.
- Shows Grok credits as one combined weighted usage bucket, with Imagine, Chat, Grok Build, and API displayed as contribution segments.
- Merges compatible snapshots at the meter level, so ChatGPT data from multiple endpoints can appear together without keeping stale feature quota when a feature becomes blocked.
- Shows the active ChatGPT workspace's subscription, ChatGPT and Codex plan allowance, and separate file and feature limits.
- Rechecks ChatGPT quotas every 30 seconds while its tab is visible, and updates changed values without reloading the page.
- Keeps short-lived local cache and backoff state to avoid noisy refresh loops.
- Provides local estimate counters on other platforms; ChatGPT and Muse use server quota readings.
- Supports English and Simplified Chinese UI, with browser-language auto detection and manual language selection.

## Using the panel

- **Quick view** Hover over the chip or use Tab to focus it. Move the pointer into the note to read each value and its own time. This uses the latest readings without requesting more data.
- **Open and move** Click, tap, or press Enter or Space to open the panel. Drag the chip to any screen edge. Closing the panel returns it to that spot. Escape dismisses the topmost settings, note, or panel.
- **Organize** Select stars to pin groups in the order you choose. Unpin a group to return it to its usual place. Select a heading to collapse the group to a summary. Use the alert count to visit affected rows in turn. Temporary expansion preserves the saved layout.
- **Read updates** When a ChatGPT query fails, affected readings carry a “Previous” label. After a countdown ends, wait for the next reading to confirm recovery. Use the refresh button to retry when available.
- **Settings** Use the gear to choose a language, toggle hover details or interface motion, collapse secondary groups, expand all, or reset the layout. The panel respects the system preference for reduced motion.

Language is shared across sites. The browser saves pin order, collapsed groups, hover and motion per platform. ChatGPT also separates accounts and workspaces, even when names match. Changes are temporary while the identity is unknown. If storage fails, the panel keeps your current choices and offers a retry.

## Chihiro’s companion journal

Tap Chihiro’s cheeks, hat, bunny, or shoes. Hold and slide across her head to pet her, or tap the brim twice to see her hold on to her hat. Drag the readings to move the chip. You can also focus Chihiro and press Enter or Space.

When you open the panel, Chihiro peeks around the side and Bunny follows a moment later. When neither side has room, she hooks both hands over the top edge and peeks up. Tap her fingers to make her giggle. In tight spaces she follows a star and winks from the title icon. Tap that icon to replay the wink. Closing the panel returns her to the chip.

Open **Settings → Play** to replay all 31 actions and expressions. Quiet, Daily and Lively set the pace of idle actions and greetings. Animation and proactive messages have separate switches. Reduced motion keeps interactions available through still poses. Panel warnings remain visible when messages are off.

All seven sites in one browser profile share progress. Each local day, earn one bond point for the first deliberate panel opening and another for the first interaction. Either counts as a day together. Taking a break preserves progress.

| Bond | Moment | How to respond |
| --- | --- | --- |
| 3 | High five | Tap her raised palm |
| 8 | Find Bunny | Look for ears peeking from behind a shoulder |
| 16 | A little note | Tap to read, then tap again to fold it away |
| 30 | A pat, please | Tap or stroke her head after she takes off her hat |
| 50 | A bunny hug | Respond to her open arms and watch her cuddle Bunny |

The journal also supports buttons and keyboard replies. Run `node scripts/widget-preview/build.mjs` and open `output/playwright/panel/preview.html` to try the full set offline or start from day one. Demo progress stays on that page. See the [local implementation plan](docs/mascot-companion/plan.md) for details.

## Supported Platforms

| Platform | Supported URLs | Main Data Sources |
| --- | --- | --- |
| Grok | `https://grok.com/*` | `grok_api_v2.GrokBuildBilling/GetGrokCreditsConfig` gRPC-web credits config |
| Claude | `https://claude.ai/*` | `/api/organizations`, `/api/organizations/{orgId}/usage` |
| ChatGPT | `https://chatgpt.com/*` | `/backend-api/conversation/init`, `/backend-api/wham/usage`, `/backend-api/files/library/storage/usage`, `/backend-api/accounts/check/...`, `/backend-api/accounts/{account_id}/remaining_balance` |
| Gemini | `https://gemini.google.com/*` | `jSf9Qc` RPC inside `/_/BardChatUi/data/batchexecute` |
| Kimi | `https://www.kimi.com/*` | `/apiv2/kimi.gateway.membership.v2.MembershipService/GetSubscription` |
| Perplexity | `https://perplexity.ai/*`, `https://www.perplexity.ai/*` | `/rest/rate-limit/all` |
| Muse | `https://muse.ai/*` | `fetchSubscriptionAction` via same-origin `POST /` (Next.js server action) |

The extension can also observe same-page fetch responses for allowlisted usage endpoints. Those intercepted responses go through the same normalizers as active refreshes.
Active ChatGPT requests share the current web session lookup in page memory for up to 60 seconds; RateBucket does not persist the token or an Authorization header. The old hidden Codex analytics iframe is no longer used.

## Browser Compatibility

RateBucket has currently only been tested on Chrome/Chromium-based desktop browsers.

Known working target:

- Google Chrome / Chromium-compatible desktop builds

Other Chromium-based browsers may work, but have not been systematically tested. Firefox, Safari, and mobile browsers are not officially supported.

## How It Works

RateBucket is built as a Manifest V3 extension:

- `content.js` runs on supported sites and owns the floating UI.
- `mainWorldBridge.js` runs in the page's main world so platform fetch behavior can be observed when needed.
- `serviceWorker.js` handles injection support and one-time retired-feature cache cleanup.
- Platform parsers normalize raw endpoint shapes into shared usage snapshots.
- Grok credits are decoded from a gRPC-web protobuf response and normalized locally into weighted usage meters.
- `chrome.storage.local` stores normalized snapshots, local estimate counters, retry state, language, panel preferences and companion progress.

No project-owned backend is used.

## Muse quota updates

Muse shows the weekly plan's used/remaining percentage and reset countdown, plus additional usage with the official token balance text and “Never expires”. Every refresh uses the returned balance, total, and official text; the extra token balance is not fixed, and its internal numeric unit is not converted into tokens. Official plan and balance text follows the Muse page language; widget controls follow RateBucket's language setting.

On first load, RateBucket checks the current login before displaying cached Muse readings. Visible Muse tabs check freshness every five seconds and reuse successful readings for a minute. Timeouts and network failures retry after 5, 15, then 60 seconds, without requiring a chat message or page reload. Polling pauses while hidden and resumes when visible again. Manual refresh is also available. Temporary failures keep the previous readings and query time with an explicit notice; authentication failures clear the Muse readings and cache and retain the longer retry backoff.

The page bridge discovers the current `fetchSubscriptionAction` reference from Muse's loaded, same-origin scripts, prioritizing later application chunks and scanning at most four at once using the browser cache. Workers continue independently; new chunks restart pending scans so late-loaded usage code can be discovered even if all workers are stalled. Discovery stops immediately and cancels remaining scans when a reference is found. It caches the reference in page memory and rediscovers it once if the server rejects an outdated action ID. Discovery and the quota request share a ten-second timeout, including scan restarts; errors distinguish discovery, request, and response-reading stages. Passive observation matches only the discovered quota action and returns Muse's original response without consuming its stream. Only normalized quota fields are retained.

## Download A GitHub Release

The current extension package is published as a GitHub Release asset:

- [Latest RateBucket release](https://github.com/Chihiro521/RateBucket-rate-limit-bucket/releases/latest)

Download the zip asset from the release page, unzip it, and load the extracted extension directory through `chrome://extensions` with Developer mode enabled.

## Visual Design

The widget pairs navy and cream with gold accents. [See how Chihiro adapts to the space around the panel](docs/mascot-companion/three-forms.png). For Chrome Web Store publication or standalone asset reuse, make sure the visual assets have clear ownership or replace them with original project branding.

## Third-Party IP Notice

RateBucket is an independent project and is not affiliated with, endorsed by, sponsored by, or approved by miHoYo, HoYoverse, Cognosphere, or any related rights holder. All trademarks, character references, copyrights, and visual IP belong to their respective owners.

If you are a rights holder and believe any bundled visual asset, naming, or presentation in this repository infringes your rights, please open a GitHub issue or contact `1139524867@qq.com`. I will review the request and remove or replace the disputed material promptly.

## Install From Source

Install dependencies:

```bash
npm install
```

Build the extension:

```bash
npm run build
```

Load it in Chrome:

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select the generated `dist/` directory.

## Development

Daily development takes place on `dev`. Merge validated changes into `master`. Published versions are preserved as Git tags and GitHub Releases.

The Release extension workflow tests, builds, and saves a ZIP for each `master` update. Pushing a matching `v<version>` tag publishes the tested ZIP from that commit to GitHub. Submit the same ZIP separately to the Chrome Web Store for review. Release artifacts are retained for 90 days.

Edit `README.en.md` or `README.zh-CN.md`, then run `npm run docs:build` to update the bilingual repository README.

Run tests:

```bash
npm test
```

Build production files:

```bash
npm run build
```

Run `node scripts/widget-preview/build.mjs` and open `output/playwright/panel/preview.html` to try all seven platforms offline. The preview uses the extension widget with sample data and temporary preferences that reset on reload.

The repository uses TypeScript, Vite, and Vitest. There is no separate formatter or linter command, so keep edits consistent with nearby code.

## Repository Layout

```text
src/background/   Extension service worker
src/content/      Floating widget, styles, bridge client, estimators, probes
src/injected/     Main-world bridge code
src/platforms/    Platform detection, endpoint logic, normalizers, merge types
src/storage/      chrome.storage.local helpers
src/utils/        Shared utilities
tests/            Vitest unit tests
scripts/          Build scripts
dist/             Generated extension output
```

`dist/` is generated by `npm run build`.

## Privacy And Security Boundaries

RateBucket is designed to stay local where possible:

- It does not save cookies.
- It does not save platform tokens.
- It does not read Authorization headers.
- Image notices transiently inspect final replies in page memory and retain only the notice type, provenance and cooldown; chat content and raw message streams are not stored.
- It does not include analytics or telemetry.
- It does not request `cookies`, `webRequest`, `tabs`, or `activeTab` permissions.
- `chrome.storage.local` stores normalized usage data, local counters, retry metadata, language and panel preferences. Layout records use group identifiers and the existing hashed ChatGPT scope. Workspace names stay out of these records.
- The companion stores activity, animation and message preferences, bond points, days together, the last earning date, daily flags, unlocks and the last greeting time locally. Recent quota transitions use short identifiers, states and timestamps to avoid duplicate messages across tabs. The companion does not read editor text.

Same-site requests may use the browser's existing login session for that website, but RateBucket does not read or store cookie values.

The extension requests host access only for Grok, Claude, ChatGPT, Gemini, Kimi, Perplexity, and Muse.

## ChatGPT quota updates

ChatGPT uses conversation/init, wham/usage, and library storage usage. In a team workspace, RateBucket also checks remaining_balance for the selected workspace. The visible page checks every 30 seconds and also accepts observed quota responses. Requests run independently. Failures do not reset the age of successful readings.

[OpenAI's shared allowance](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits) covers higher reasoning, voice, image generation and Codex. Instant text chats are excluded. On Plus and Business Standard, both the five-hour and weekly windows must have usage left. Each resets independently. Pro and Business Premium use a weekly window only.

The chip shows the remaining percentage for each plan window the server returns. The panel adds a separate reset countdown for each window. Extra credits, available resets, model limits and library capacity (GiB) are listed separately. Ordinary quota readings are marked stale after two minutes and retained for up to 30 minutes.

The panel shows the active workspace's credit balance or your personal credits when you switch back. If only a generic balance is available, the panel labels it “Credits”. When ChatGPT supplies a monthly spending limit for you, “My monthly limit” shows it separately with any reset time. A zero credit balance does not trigger a plan alert.

RateBucket drops legacy image counts and never converts a percentage into an image count. The Image Generation row appears only when the server reports a specific limit or a final assistant reply on the current page reports a daily limit. The row labels assistant estimates and shows an unknown recovery time when none is provided. It changes to “Recovery unconfirmed” at the reported time, after at most 24 hours, or after 30 minutes without a time. A new report updates the row and a successful image result removes it. RateBucket only observes current-page requests and related responses. It does not generate images, retry requests or fetch historical chats.

Subscription shows the active workspace by default. When you have multiple workspaces, select **Show all workspaces** inside the subscription group to see your personal plan and Business workspaces. Switching workspaces collapses the list. The countdown uses the renewal date for renewing plans and the expiry date after cancellation. Free plans have no countdown. Dates use browser local time and countdowns update every second.

RateBucket uses the page's accounts check when available, with a fallback if it misses that response. Manual refresh, passing a subscription date and long sessions also trigger a check. One response covers all workspaces. Only the current workspace's normalized subscription reading is cached, independently of the 30-minute quota TTL. Workspace names stay in memory.

Normalized ChatGPT readings are cached under a hashed user/account scope. Authentication remains in page memory for up to 60 seconds. Old IP-check settings and unscoped ChatGPT caches are removed once on upgrade. The original theme and mascot remain; UI updates preserve scrolling, focus and dragging.

## Debug Logging

Debug logging is off by default. To enable it on a supported site:

```js
localStorage.setItem("aiUsageDebug", "1");
```

Disable it with:

```js
localStorage.removeItem("aiUsageDebug");
```

Raw endpoint responses are not persisted, even when debug logging is enabled.

## Chrome Web Store Status

RateBucket can be distributed from source or packaged for Chrome Web Store updates. Store-facing materials live in `chrome-webstore-archive/`.

Before submission or update, review:

- extension icons, including a 128x128 PNG icon;
- store screenshots and promotional images;
- a hosted privacy policy that matches the extension's actual behavior;
- clear permission explanations for `storage`, `scripting`, and host permissions;
- final listing copy that describes the extension's single purpose;
- visual assets with clear ownership or licensing.

Until then, use the source installation flow above.

## Known Limits

- Supported platforms use internal or site-owned web APIs that may change without notice.
- ChatGPT usage fields are expected to be the least stable. Some ChatGPT feature quota values can only be observed from page fetch responses and may remain marked as captured/cache data when active refresh endpoints return `401`.
- ChatGPT blocked feature responses replace the matching feature quota meter so disabled features do not keep a stale positive remaining count.
- Grok currently uses the new credits config gRPC-web endpoint. The old `/rest/rate-limits` path is no longer treated as authoritative.
- Gemini uses a Google Web internal batchexecute RPC, so fields and token sources may change with the page implementation.
- Perplexity's rate-limit endpoint does not currently provide authoritative weekly caps or reset timestamps.
- Claude and Grok response shapes may also change.
- Estimate mode only counts local actions in the current browser and is not authoritative quota data.
- ChatGPT subscriptions support multiple workspaces on one login. Usage is limited to the active workspace. RateBucket does not aggregate other accounts or members or sync across devices.

## License

RateBucket is released under the MIT License. See [LICENSE](LICENSE).

The bundled visual assets are part of the current project package. Before publishing to the Chrome Web Store or reusing those assets separately, confirm their ownership/licensing or replace them with fully original branding assets.

## Acknowledgements

A small nod to my informal teachers and collaborators:

- Claude, the resident philosopher.
- [Codex](https://github.com/codex), the coding collaborator for implementation, testing, and release maintenance.
- GPT, the most pragmatic pair-programming partner.
- Grok, the back-channel rumor desk.
- Gemini, the occasional spark of inspiration, even when mostly cameoing.
- Kimi, the diligent note-taker who keeps the quota in check.
- Perplexity, the research scout now reporting its own bucket.

This project was built by a human, with plenty of conversations along the way.
