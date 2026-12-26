# Changelog

## v0.2.0

- Hover over the chip or focus it with the keyboard to see quota windows and reset times without another request. Drag the readout to dock it at any edge.
- Pin groups in your preferred order, collapse them to summaries and jump to warnings. Layouts stay local to each site, with separate layouts for ChatGPT accounts and workspaces.
- Distinguish previous ChatGPT readings from refreshed values when only some requests succeed. Wait for a fresh reading before indicating a reset.
- Bring Chihiro to life with 31 actions and expressions. She peeks around the side of the panel, holds its top edge or appears in the title as space allows.
- Share progress across all seven sites in the same browser profile. Unlock five interactions starting with a high five. Choose an activity level or turn off animations and messages independently.
- Update the interactive website demo and document the local preferences and progress records. Browser permissions are unchanged.

## v0.1.9

- Updated the v0.1.9 package to show the selected ChatGPT workspace's credit balance, personal credits and the member's monthly spending limit separately. A zero balance leaves the plan indicators unchanged.
- Show ChatGPT and Codex plan usage together. The chip displays both five-hour and weekly percentages when available, or just the weekly percentage on plans with a single weekly limit.
- Highlight windows with 5% or less remaining and keep small positive balances distinct from zero. Show each window's own reset countdown in the panel.
- Remove the legacy image count, including cached readings. Keep explicit image-limit notices and recovery estimates until a successful image result clears them.
- Replace plan windows together when the server changes the set of limits. Keep model-specific limits and extra credits separate.

## v0.1.8

- Show the active ChatGPT workspace's plan by default. Expand Subscription to see the other workspaces on the same login, with duplicate aliases removed.
- Distinguish renewal from expiry, label free plans, and keep cached subscription dates scoped to the active workspace.
- Recover Muse startup timeouts and network failures automatically with 5-, 15-, then 60-second retry delays, while retaining minute-long freshness for successful readings and pausing polling when hidden.
- Restart Muse action discovery when new application chunks arrive, so stalled scans of older scripts cannot block a late-loaded quota action.
- Discover the Muse subscription action in Next.js's new `static/immutable/chunks` directory as well as the previous `static/chunks` directory.

## v0.1.7

### Fixed

- Treat Claude's explicit `used_percentage` values as percentage points, so 0.5% and 1% are no longer misread as 50% and 100%. Existing rounding for display is unchanged.
- Preserve the existing handling of Claude responses that use `utilization`.

## v0.1.6

Prepared on 2026-10-26 for synchronized Chrome Web Store and GitHub publication.

- Show ChatGPT image-limit reports and estimated recovery time in the existing image row.
- Require actual image success to confirm recovery; do not treat uncalibrated 120 readings as available quota.
- Isolate account state and discard late responses from a previous account.
- Simplify image detection by inspecting completed responses and related asynchronous results.
- Add GitHub Actions packaging and tag-triggered releases that reuse the tested ZIP.
- Validation: 186 tests passed; TypeScript and extension builds passed.

## v0.1.5

Prepared on 2026-10-13 for Chrome Web Store and GitHub publication.

### Added

- Support Muse weekly usage, remaining percentage, reset countdown, and additional usage balance using the current page's subscription action.
- Display Muse's returned token balance text dynamically, without treating the internal balance as a fixed token conversion.
- Query Muse on startup and every minute while visible; pause polling while hidden and retain manual refresh.

### Fixed

- Discover Muse's current action from later application chunks using four independent workers. Stop and cancel other scans as soon as the action is found, so one unrelated slow script cannot block discovery.
- Distinguish Muse action-discovery, request, and response-reading timeouts within the shared ten-second deadline.
- Clear Muse readings on authentication failure and retain the last successful readings and check time during temporary failures.
- Keep Muse's collapsed widget on one line and remove excess spacing between its platform name and remaining quota.
- Retain ChatGPT subscription expiry independently of the ordinary quota TTL and update its local countdown every second.

### Validation

- `npm test`: 149 tests in 19 files passed.
- `npm run build`: TypeScript and all three extension builds passed.
- Authenticated Muse requests returned HTTP 200; weekly percentage, reset timestamp, and official extra-balance text were verified.
- Browser UI fixture checks covered desktop and narrow-screen layouts; regression tests cover slow chunks, action rediscovery, refresh visibility, authentication failure, and original response integrity.

## v0.1.4

Prepared on 2026-10-02 for synchronized Chrome Web Store and GitHub publication.

### Changed

- Refresh ChatGPT quota endpoints independently every 30 seconds while visible, with concurrent partial updates, request deduplication and per-endpoint backoff.
- Add library capacity and available reset opportunities; keep image quota explicitly uncalibrated without adding historical image statistics.
- Preserve the original UI theme and mascot while keeping scroll, focus, language selection and drag nodes stable during updates.
- Remove IP detection and PoW/account-status heuristics, including their listeners, storage and third-party host access.
- Isolate cached quota by confirmed account scope and remove retired records on upgrade.

### Fixed

- Read explicit percent fields as percentage points rather than guessing ratios.
- Anchor relative resets at response reception and preserve per-meter timestamps through failures.
- Prioritize explicit blocking and prevent optional zero balances from implying plan exhaustion.
- Filter ChatPass sublimits without changing ordinary five-hour or weekly windows.
- Fit narrow/short viewports, including pages with scrollbars.

### Validation

- `npm test`: 102 tests in 16 files passed.
- `npm run build`: TypeScript and extension builds passed.
- Local browser UI fixture checks completed; no real-account generation requests were sent during validation.

## v0.1.3

Released on GitHub as `v0.1.3`.

Release page:

- https://github.com/Chihiro521/RateBucket-rate-limit-bucket/releases/tag/v0.1.3

### Release

- Publish the live ChatGPT/Codex quota refresh already released on GitHub as `v0.1.2` to the Chrome Web Store under version `0.1.3`.
- Runtime behavior is unchanged from GitHub `v0.1.2`; the manifest/package version is incremented so the Chrome Web Store accepts the update.
- Use the same root-manifest ZIP for the Chrome Web Store package and the GitHub Release asset.

## v0.1.2

Released on GitHub as `v0.1.2`.

Release page:

- https://github.com/Chihiro521/RateBucket-rate-limit-bucket/releases/tag/v0.1.2

### Changed

- Recheck ChatGPT feature and Codex quotas about once a minute while a ChatGPT tab is visible, without reloading the page.
- Read Codex limits from the verified `/backend-api/codex/usage` endpoint, with `/backend-api/wham/usage` as a fallback.
- Show the last successful quota check separately from the last value change.

### Fixed

- Removed the hidden Codex analytics iframe probe and obsolete `/codex/settings/usage` JSON parsing.
- Use the current ChatGPT web session only for the active request; no access token or Authorization header is persisted.
- Avoid stale responses overwriting newer quota readings and back off after failed requests.

### Validation

- `npm test` (70 tests passed)
- `npm run build`
- Verified in Comet that a timed Codex request returned HTTP 200 and the displayed five-hour and weekly remaining percentages matched the response.

## v0.1.1-chatgpt-usage

Released on GitHub as `v0.1.1-chatgpt-usage`.

Release page:

- https://github.com/Chihiro521/RateBucket-rate-limit-bucket/releases/tag/v0.1.1-chatgpt-usage

### Changed

- Added ChatGPT subscription expiry parsing from observed accounts-check responses.
- Improved ChatGPT reset-time formatting with two-unit previews such as `23h 59m` and `6d 23h`.
- Added explicit ChatGPT feature labels for deep research, image generation, Odyssey, and computer-use style features.
- Grouped GPT-5.3 Codex Spark additional rate-limit windows under the Codex section.
- Removed the ChatGPT half-collapsed panel state and kept the full panel or hidden restore chip behavior.

### Fixed

- Treated `limits_progress.reset_after` as either an absolute timestamp or relative seconds based on its actual shape.
- Normalized `blocked_features` object responses into zero-remaining feature meters.
- Reused the canonical feature meter key for blocked ChatGPT features, so disabled features replace stale positive quota during snapshot merge.
- Avoided actively polling the ChatGPT accounts-check endpoint during refresh because it can return `401` outside page-owned request flows.

### Validation

- `npm test`
- `npm run build`

## v0.1.1-grok-4ac56a6

Released on GitHub as `v0.1.1-grok-4ac56a6`.

Release page:

- https://github.com/Chihiro521/RateBucket-rate-limit-bucket/releases/tag/v0.1.1-grok-4ac56a6

### Changed

- Migrated Grok usage collection from the retired `/rest/rate-limits` flow to `grok_api_v2.GrokBuildBilling/GetGrokCreditsConfig`.
- Added gRPC-web protobuf decoding for the Grok credits config response.
- Changed Grok display semantics from independent remaining-limit meters to one combined weekly Grok usage bucket.
- Rendered Imagine, Chat, Grok Build, and API as weighted contribution segments inside the Grok total usage bar.
- Renamed the Grok total label from `SuperGrok limit` to `Grok limit`.
- Rebuilt `dist/` for the Chrome extension package.

### Fixed

- Prevented Grok `1%` product usage values from being normalized as `100%`.
- Mapped Grok product enum values `1` and `2` to `Grok Build` and `API`.

### Validation

- `npm run build`
