# Changelog

## 0.0.1 (Unreleased security fixes)

### Added

- Add a single $14.99/month SoundKit Premium plan for fans and artists with effective-dated Stripe price versions, an admin-only dry-run-first $22.99 legacy cohort repricing option, and a monthly creator pool funded at 20% of billed Premium revenue (floor $2.50, cap $5.00).

- Revamp the public `/shop` storefront and add `/shop/$id` product detail pages across web and Expo mobile with Printful POD merch, pure-CSS/native Vinyl, CD, and DVD media showcases, interactive color/size/format variant selectors, cart support for Printful merch variants, and mobile-native viewport/touch polish (#558).

- Add an artwork upload and placement editor for supported Printful DTG templates, visual color previews, saved draft configuration, variant selection, generated mockup review and processed-file publishing gates; return creators to Merch Studio with a publish confirmation, and share positioned layers across previews and fulfillment and connect merch variants through the cart (#554).

- Add a dry-run-first maintenance task to verify Fourthwall brand/model matches against Printful's complete live catalog and enable only supported, priced, in-stock DTG blanks while preserving existing retail bounds (#556).

- Add a visual Merch Studio catalog with product details, category browsing, and a unified searchable product manager and creation chooser (#551).

- Give medium Kimi reviews bounded headroom after observed partial coverage, preserving strict completion/publication gates (#523).

- Add an opt-in isolated staging stack with scoped synthetic media uploads, separate browser/native sessions, deployment without production provider keys and real login/media smoke checks (#520).

- Add guarded isolated staging bootstrap and synthetic Better Auth/catalog fixtures, with separate runtime/migration credentials and database identity checks (#517).

- Add a shared deployment identity manifest and redacted isolation preflight with actual nonproduction database-marker validation; report existing preview risks before cutover (#515).

- Added transaction-bound analytics events, leased export/replay, private per-stage Basin/R2 archives, UTC account cohorts, per-record quarantine, scoped operational controls, erasure controls and observational commerce reconciliation with explicitly gated analytics migrations and recovery from incomplete saved export credentials, plus read-only CI credential diagnostics with optional token labels, bounded failure reasons and verified migration recovery checks and resilient private test diagnostics (#500).

- Kept strict Kimi completion gates, allowed a bounded higher review budget and per-task headroom for larger PRs, and published findings as PR comments when GitHub rejects inline locations (#503).
- Added shared cookieless, memory-only Traks tracking for SoundKit and Bio, with redacted routes, strict event properties, real playback and onboarding outcomes, and repeatable goals/funnel configuration (#496).

- Added pinned Kimi Open Code Review for standalone use and trusted pull requests, with bounded usage, saved review artifacts, and completion gates (#493).

### Fixed

- Make admin Stripe catalog sync create or match the single $14.99/month Premium Stripe price, record its effective price version, bind `STRIPE_SOUNDKIT_PREMIUM_MONTHLY_PRICE_ID` for production deploys, reject non-monthly Stripe prices, and prevent overlapping effective-dated price versions.

- Fund all active Premium subscriptions beyond the first 200 in creator rewards, refresh held earnings on mid-month reruns without duplicate emails, idempotently close completed accounting periods with payout scheduling, keep payable/paid allocation rows immutable, and preserve live-battle viewing for any active Premium subscription.

- Bound weekly and monthly digests to their completed calendar period, count verified playback sessions and completed non-canceled battles instead of public track rows and stale battles, filter fan purchases to paid orders in period, skip quiet periods, and remove the 100-recipient cap so digest stats are accurate and do not repeat unchanged emails (#576).

- Log uncaught API exceptions with the route and request ID at the global Hono error boundary so production failures retain diagnostic details while public responses remain generic (#568).

- Align Cloudflare worker environment inference with the `@alchemy.run/cloudflare` package so server binding types stay available after the Alchemy v2 state-store upgrade (#565).

- Carry the analytics sink and queue deletion safeguards forward to Alchemy beta.88 and update provider tests for the split Cloudflare package.

- Remove the `Official Creator Store` badge from the public `/shop` page header (#562).

- Refresh the reviewed public schema baseline hash for `packages/db/src/schema/fulfillment.ts` after TypeScript-only JSONB type and policy constant updates so production deployments pass the schema contract gate (#560).

- Allow preview queue consumer teardown to complete when its parent queue has already been deleted, while preserving other API errors (#550).

- Preserve playback and queue edits made before authentication resolves instead of overwriting them with stored history (#547).

- Wait for successful authentication resolution, preserving legacy queues through transient session errors, before restoring player storage and discard unowned legacy queues for anonymous sessions.

- Reject browser-stripped tab and newline characters in persisted player URLs before validating relative paths.

- Harden `AudioPlayerProvider` storage persistence and playback state: perform one-time legacy storage migration instead of dropping unscoped state on every read, return fresh empty state objects, use ref-backed guards for rapid `addToQueue` and `setCurrentTrack` calls, filter unplayable `blob:` tracks before persisting, and clear `togglePlayRef` when hidden (#547).
- Ignore late geolocation callbacks after leaving the explore page to prevent stale navigation (#545).

- Restore explore preferences once after hydration, validate bounded region labels, preserve legacy regional scope inference, and clarify location prompt states (#545).

- Remove `/?upgraded=false` URL pollution on `/`, move explore `localStorage` reads out of render with validated region state and slug-to-label formatting, add `AbortController`/timeout and distinct error state to reverse geocoding, replace nested `<Link><Button>` header actions with `<Button asChild><Link>`, and hide decorative sidebar brand text from screen readers (#545).
- Redirect unauthenticated `/library/playlists` visits to `/login?redirect=%2Flibrary%2Fplaylists`, populate and label `/live/battles` filter comboboxes on initial render, remove duplicate `<h1>` headings and nested interactive hero CTAs across `/live/*`, move the homepage canonical tag out of `__root.tsx` while removing the duplicate viewport meta tag and handling `router.invalidate()` rejections, and harden `/login` redirect sanitization against `/\`, control characters, and `/login` loops (#543).

- Assert exact artist and fan landing routes in real staging login journeys, preserving fixture identity and media authorization checks (#540).

- Allow a bounded three-minute wait per new preview domain after observed certificate propagation delays, preserving TLS validation (#538).

- Move real-backend journeys off production into guarded, serialized synthetic staging, add browser/Bio/account-switch media checks, and explicitly gate unconfigured commerce (#538).
- Grant preview cleanup read-only PR metadata access, verify closed state before cleanup, and refresh retired preview URLs and isolation guidance (#536).

- Make synthetic staging CAPTCHA bypass explicit only after isolated deployment identity checks, preserving production/shared-preview fail-closed behavior (#529).
- Send JSON during staging logout cleanup and verify that each synthetic session is revoked (#529).
- Disable Hyperdrive query caching on the shared authoritative database connection so revoked sessions and changed permissions are read freshly (#532).
- Cap nonproduction Hyperdrive origin pools to leave room for staging administration and fixtures (#532).
- Revoke digital purchase grants only after confirmed full transaction refunds, retain partial/free/independent grants, and preserve receipt history without revoked download links (#527).

- Align guarded track playback with retained direct/project purchases and accepted project collaborators, while blocking ordinary listeners after privacy/deletion changes (#525).

- Preserve completed/refunded checkouts during stale reconciliation; require confirmed provider expiration and atomically recheck local payment/order state (#514).

- Make analytics migration connections compatible with PlanetScale pooling while retaining bounded client queries, transaction-scoped migration locks and SQL timeouts (#511).

- Keep local analytics labeled as test even with a production profile, and provide bounded review headroom for large analytics releases (#500).

- Record confirmed individual Stripe refund IDs/amounts idempotently, preserve partial/pending states and protect full refunds from late Checkout settlement with metadata-independent Session binding; add guarded lifecycle-subscription maintenance (#509).

- Kept native discovery tied to the selected region, collapsed empty discovery rails with explicit global exploration, preserved authenticated Request inputs, cleared playback on account changes, and handled desktop cold-start deep links (#506).

- Bound Bio sign-in tip actions to the initiating profile, prevented completed handoff replay and duplicate tab views, restored video retry telemetry, and loaded review publication helpers from the trusted base revision (#504).

- Aggregated qualified artist playback counts once per discovery query, retaining ranking and cursor semantics without production schema changes (#497).

- Reclaimed Hyperdrive configurations leaked by closed preview PRs, preventing account quota exhaustion from blocking server uploads and causing downstream queue-handler errors (#492).
- Covered native playback handoff races during deferred credential reads, including track switches, clearing playback, and reselecting the same track (#487).

- Kept regional discovery results tied to the selected region, collapsed empty rails, and labeled broader recommendations separately; stopped cross-region pagination substitutions (#481).

- Scoped saved playback queues to the current account and discarded legacy unscoped private playback metadata (#482).

- Addressed PR #463 review: enabled signup verification and a resend action, kept unmatched paid webhooks retryable with warnings, and verified completed R2 uploads before registering Open Verse assets (#461).
- Bound successful Checkout fulfillment to the transaction's stored Stripe session rather than trusting event metadata alone (#311).
- Recorded failed delayed Checkout payments with session-bound, conditional status updates that preserve settled orders (#311).
- Required caller-owned upload keys and upload-intent claims before registering Open Verse submission assets on another artist's track (#331).
- Revalidated original source authority before rendering cached project export snapshots and serving existing exports through project downloads or the media proxy (#461).
- Required verified email ownership for administrator-email authorization (#461).
- Restricted native playback cookies to the configured API guarded playback endpoint, discarded stale source loads, revoked sessions after password recovery, and required verified organization invitation recipients (#487).
- Restricted public track detail to published, non-deleted tracks and required retained purchases for nonowner downloads after privacy/deletion changes (#461).
- Validated existing track ownership before project creation and rechecked source ownership and current workspace membership before exports (#461).
- Prevented unsettled Checkout sessions from marking orders paid or initiating fulfillment and tip transfers (#461).
- Disabled persisted video drafts and removed legacy drafts when persistence is disabled (#461).
- Enforced playlist owner authorization and current track visibility throughout library reads and mutations, retaining buyer-scoped purchase access (#485).
- Fixed malformed purchase/collaboration visibility subqueries that made recent-library queries fail, and added isolated PostgreSQL/pgvector coverage to CI (#501).

## Unreleased

### Added

- Added a persistent mixed audio/video queue with supported YouTube controls, hosted-video picture-in-picture and a visible floating video player across route changes (#480).

### Changed

- Move PR previews and cleanup to isolated staging credentials, domains and shared backing resources, with real session/media/logout verification before deployment succeeds (#534).

- Replace automatic production public-schema push and implicit extension creation with a reviewed, read-only source/column compatibility gate and post-deploy health checks (#522).

- Matched website sign-in, signup, and password recovery forms to the native dark auth shell, compact fields, rounded card, white primary action, and dark security widget (#469).
### Fixed

- Treated artist and fan onboarding progress persistence as best-effort so transient client network failures no longer surface as unhandled fetch rejections in Sentry, and made onboarding state restore fall back to a fresh start when the state fetch fails (#490).
- Prevented the track action menu from retaining a page pointer lock after an edit dialog closes, while keeping dialogs modal and verifying focus containment (#479).
- Added Google sign-in to Bio signup and the secure account handoff, verifying sessions before storing tokens and preserving bearer authentication through artist and fan onboarding; covered custom preview API domains for every mocked auth and onboarding request in browser tests (#478).
- Used a spectator session for the public battle-chat smoke test so participant redirects cannot race its waiting-room assertion (#477).
- Passed optional Google OAuth credentials into production deployments, bound the client secret securely, and covered the Google button/logo and sign-in request on all credential pages (#475).
- Isolated mocked browser state per retry so a partially completed attempt cannot contaminate the next attempt (#473).
- Corrected the regional analytics selection flag so clearing a region reports no specific region selected (#471).
- Counted content playback after preroll and on repeat without counting pauses as new starts; isolated Traks errors from user actions and rejected non-finite event values (#467).

### Added

- Instrumented privacy-first Traks analytics and configured conversion funnels and goals (`#467`):
  - Forwarded web `capture()` events to `window.traks()` with flat scalar property sanitization and value tracking (`apps/website/src/lib/analytics.ts`).
  - Added playback telemetry events (`track_play_started` and `track_play_completed`) to the audio player (`apps/website/src/components/explore/music-player.tsx`).
  - Instrumented regional selection (`region_selected`) and fallback triggers (`region_fallback_served`) to track multi-state listener engagement.
  - Configured 16 Traks conversion goals and 3 conversion funnels over MCP for onboarding, audio engagement, and uploads.

- Added seamless global fallback for empty regional exploration on the website (`#465`):
  - Wired `withGlobalRegionFallback` into web catalog hooks (`apps/website/src/lib/soundkit-api-hooks.ts`) for tracks, artists, public projects, videos, battles, listening parties, and live experiences.
  - When visitors detect or browse a state or region with no local releases (e.g. Virginia, Iowa, etc.), the feed seamlessly falls back to global/US catalog results so users never land on empty rails or ghost towns.

### Fixed

- Preserved ties throughout native battle record totals and charts, rendered neutral tie segments, removed invented recent-match results, and retained actual zero-percent listener retention (#458).

- Fixed real data telemetry across artist dashboard analytics and finances (`apps/native/app/(drawer)/dashboard/career/index.tsx`):
  - Replaced hardcoded fallback numbers with real telemetry: streams growth now tracks actual telemetry points or clean empty states instead of fake weekdays; audience reach displays real follower and listener retention rates; and finances reflect actual Stripe earnings balance and payout thresholds with friendly empty states instead of hardcoded $2,840.00 mock months (`#458`).
  - Fixed track ranking metrics by merging catalog tracks and analytics tracks with the highest verified play counts, strictly sorted in descending order (`#458`).
- Fixed header user buttons and avatar displays to render the authenticated user's real profile avatar (`#458`):
  - Updated `AvatarHeaderButton` (`apps/native/components/avatar-header-button.tsx`) to resolve `meQuery.data?.user.avatarUrl` via `resolveApiUrl` in addition to Better Auth session image fallback.
  - Added artist avatar button to `DashboardTopBar` (`apps/native/components/dashboard/top-bar.tsx`) beside the Menu button and to `DashboardHomeScreen` (`apps/native/app/(drawer)/dashboard/index.tsx`) in the greeting header.
  - Updated Messenger "Your note" avatar (`apps/native/app/(drawer)/dashboard/messages/index.tsx`) to display the user's real profile photo.
- Applied Apple Design and Expo fluid interface standards across native dashboard controls (`#458`):
  - Added tactile sub-150ms press feedback (`scale: 0.94–0.96`), minimum 44pt touch targets (`hitSlop`), and instant haptic responses across quick action buttons, header avatars, segmented chart tabs, and profile action buttons.
- Fixed mobile dashboard tab bar overflow by eliminating the `... More` button in iOS UIKit `UITabBarController`: pinned the 5 primary tabs to `Home`, `Music`, `Career`, `Live`, and `Messages` (`apps/native/app/(drawer)/dashboard/_layout.tsx`), ensuring both `Live` and `Messages` remain directly accessible first-class tabs on the dashboard without an iOS `... More` button (`#458`).
- Aligned dashboard screen titles and "Menu" jump button on the same horizontal line (`apps/native/components/dashboard/top-bar.tsx`) and renamed the "Jump to Section" pill to "Menu" (`#458`).
- Removed redundant "Catalog Shortcuts" section from the bottom of the mobile Music overview screen (`apps/native/app/(drawer)/dashboard/music/index.tsx`), streamlining catalog navigation into the top bar Menu modal (`#458`).
- Updated dashboard home action buttons to `Tracks` (`/tracks`), `Projects` (`/projects`), `Videos` (`/videos`), and `Share` (opens SoundKit Bio modal), and renamed subscription tier badge references from "Pro" to "Premium" (`apps/native/app/(drawer)/dashboard/index.tsx`) (`#458`).
- Fixed Hermes engine runtime crash (`TypeError: undefined is not a function`) on native Career screen caused by calling ES2023 `Array#toSorted` which Hermes does not natively implement (`#458`):
  - Added synchronous runtime polyfills for `Array.prototype.toSorted` and `Array.prototype.toReversed` in `apps/native/polyfills.js`.
  - Replaced direct `toSorted` calls with safe spread-sort helper `sortByPlays` in `apps/native/app/(drawer)/dashboard/career/index.tsx` and `apps/native/components/library-data-table.tsx`.
- Fixed Top Tracks rankings in artist analytics to strictly sort tracks by plays descending (`#458`):
  - Fixed `/v1/analytics/tracks` endpoint and mobile career analytics to sort tracks by play count descending (`toSorted((a, b) => b.plays - a.plays)`), ensuring #1 accurately reflects the most streamed track with proportional horizontal bar widths.
- Fixed duplicate React key warnings in mobile dashboard charts by generating composite unique keys (`${currentTab.id}-${point.label}-${index}`) across all chart series (`#458`).
- Fixed mobile artist dashboard Music screen layout and aspect ratio distortions (`#458`):
  - Fixed `FramelessCard` (`apps/native/components/dashboard/frameless-card.tsx`) unconstrained child image dimensions where `NativeImage` with `height: "100%"` inside horizontal scroll lists stretched vertically across the full viewport, adding an explicit container wrapper with fixed `height: cardHeight`, configurable `aspectRatio` (1:1 for tracks/projects, 16:9 for videos), and `overflow: "hidden"`.
  - Replaced unscrollable root `<View>` in `apps/native/app/(drawer)/dashboard/music/index.tsx` with a vertical `<ScrollView>`, restoring full access to Tracks, Projects, Videos, Open Verses rails, and catalog navigation.
- Prevented the artist onboarding draft from being recreated during logout navigation and allowed cold-start signup chooser hydration to complete in browser tests (#464).
- Added authenticated artist/fan signup chooser coverage and ran the mocked browser suite on pull requests before merge (#464).
- Fixed the web browser smoke tests on `master` so `Verify and Deploy` can reach the deploy jobs again: the `main application surfaces` signup assertions expected the pre-#443 single-screen signup, so they now check the credentials-first flow (anonymous `/signup` shows the credentials form; the role chooser appears only after credentials) (#464).
- Updated Explore subroutes to default to Global View rather than hardcoding Arkansas (`#465`):
  - `/tracks`, `/artist`, `/videos`, and `/projects` now default to platform-wide global discovery (`regionType: "global", region: "all"`) when unconfigured, honoring saved preferences if present.

- Removed decorative icons preceding section headers and page titles across web and mobile explore, library, and dashboard screens (`#456`):
  - Web: Removed icons from `SectionHeader` (`apps/website/src/components/explore/section-header.tsx`), explore home rails (`apps/website/src/app/_explore/index.tsx`), category explore headers (Top Songs, Projects, Music Videos, Merch/Shop, Live, Streams, Parties, Artists), project detail sections (Tracklist, Physical Editions), library pages (My SoundKit, Playlists, Purchased Tracks, Recently Played, Saved Tracks, Settings, Recently Watched), and dashboard pages (`community.tsx`, `career/merch.tsx`).
  - Mobile: Removed decorative header icons from the library bottom sheet (`apps/native/components/library-bottom-sheet.tsx`), artist leaderboards (`apps/native/app/(drawer)/(tabs)/artists/index.tsx`), shop title header (`apps/native/app/(drawer)/(tabs)/(discover)/shop.tsx`), and all native library screens (My SoundKit, Playlists, Purchased Music, Recently Played, Saved Music, Settings, Recently Watched).
  - Preserved all functional icons on navigation sidebars, drawer tabs, interactive CTA buttons, search inputs, play/heart action buttons, and list row actions.
- Fixed native `/shop` crash from `<Link asChild>` style passing and polished search/genre, library, and live screens (`#455`):
  - Replaced `<Link asChild>` with direct `Pressable` + `useRouter().push()` navigation across `apps/native/app/(drawer)/(tabs)/(discover)/shop.tsx` and `apps/native/components/genre-glass-card.tsx`, eliminating the Expo Router `You are passing an array of styles to a child of <Slot>` render error.
  - Restyled `GenreGlassCard` on `/search` and `/genres` into tactile 2-column pressable button cards matching the web explore design with continuous 16px borders, bold emojis, 15pt titles, and `scale: 0.97` press feedback.
  - Centered icons, titles, and descriptions in `apps/native/components/library-grid.tsx`, and updated `LibraryBottomSheet` to dynamically show "Dashboard" (`/dashboard`) for artists and "Open Library" (`/library`) for fans based on account type.
  - Simplified the `LiveScreen` header to "Live" with Cart and Avatar actions, removed redundant section descriptions matching Apple Music design conventions, and upgraded `BattleCard`, `StreamCard`, and `PartyCard` with duel/broadcast stages, creator presence, and high-legibility typographic hierarchies.
- Fixed native catalog queries returning empty screens when a persisted or selected region has no catalog items (`#453`): added `withGlobalRegionFallback` (`apps/native/lib/explore-region.ts` + `apps/native/lib/soundkit-api.ts`) so regional queries for tracks, projects, videos, merchandise, artists, communities, and live items automatically fall back to global results (`region: "all", regionType: "global"`) when the chosen region returns `[]`.
- Fixed native `/library` routes failing to open from the signed-in user avatar menu (`#453`): moved `library/` into `apps/native/app/(drawer)/(tabs)/(discover)/library/` so all `/library/*` routes participate in the `(discover)` `NativeStackLayout` instead of sitting as an unregistered child of `NativeTabs`.
- Fixed native region picks silently collapsing to continent-level queries (`#445`): the Discover screen's inline query builder ignored the picked country unless the scope was USA, so choosing France, the United Kingdom, or Germany all queried all of Europe and Japan queried all of Asia; it now uses the web-parity `exploreRegionQuery()` helper (`apps/native/lib/explore-region.ts` + `apps/native/app/(drawer)/(tabs)/(discover)/index.tsx`) so a country tap queries that country (`region=france&regionType=global`), a state tap queries the state, and non-Americas scopes correctly send `regionType: "global"` instead of `"north-america"`.
- Fixed the native region map rendering scopes as a zoomed chunk of the world map (`#445`): `NativeMap` (`apps/native/components/native-map.tsx`) now filters world features through the web-parity allow-list in `apps/native/lib/map-country-scopes.ts`, so e.g. the Europe scope renders only European shapes like the web app's slices; also removed the phantom "Arkansas" highlight shown in the Global view.
- Fixed native region selection resetting to Global on every remount (`#445`): the Discover region choice now persists to AsyncStorage via `apps/native/lib/region-store.ts` and is restored on launch, and the region picker card shows the selected country/state name with its scope as the badge instead of only the scope label.

### Added

- Added Instagram-style Messenger for mobile artist dashboard (`apps/native/app/(drawer)/dashboard/messages/`) (`#458`):
  - Created thread inbox screen (`index.tsx`) featuring logged-in artist username header with unread indicator dot, search bar with quick query filtering, horizontal "Notes" avatar rail with speech bubbles ("Your note", "Familiar isn't always what's best I suppose..", "Have you voted?"), "Messages" and "Requests" tabs, and conversation list with online indicators and live typing badges (`typing...` with pulsing purple dots).
  - Created direct message chat screen (`[id].tsx`) featuring back navigation, contact header with "Business chat" subtitle, call & video action buttons, chat bubbles (purple sent bubbles, dark gray received bubbles), video/track collaboration cards, live typing indicator bubble (`● ● ●`), slash commands picker (`/collab`, `/share`, `/help`) with collaboration proposal draft modal, and sticky bottom input bar with camera button, multiline message input, voice mic, photo gallery, sticker, and send actions positioned cleanly above the virtual keyboard.
  - Added typed query hooks in `apps/native/lib/soundkit-api.ts` for messaging (`useConversationsQuery`, `useConversationMessagesQuery`, `useSendMessageMutation`, `useMarkConversationReadMutation`, `useFriendsQuery`).
- Added interactive SoundKit Bio Link modal on Dashboard Home screen (`apps/native/app/(drawer)/dashboard/index.tsx`) triggered by the "Share" action pill, with clipboard copy, native system share sheet, and spring pop animation on modal dismissal (`#458`).
- Added automatic search input focus and virtual keyboard summon on mount for the native Search tab (`apps/native/app/(drawer)/(tabs)/search/index.tsx`) via `useFocusEffect` and `autoFocus` (`#458`).
- Enhanced mobile artist dashboard charts with purpose-fit visualizers, empty states, and delta context using `react-native-gifted-charts` (`#458`):
  - Upgraded `StatChartCard` (`apps/native/components/dashboard/stat-chart-card.tsx`) with specialized chart rendering modes: smooth curved area sparklines with vertical gradient fills for trending telemetry (Streams Growth, Direct Tips), ranked horizontal bars with rank badges and play counts for category rankings (Top Tracks), 100% split segmented bars for cohort comparisons (Audience Reach: Returning Fans vs. New Listeners; Live Crowd Votes: Your Share vs. Opponents), progress goal meters towards the $10.00 auto-deposit threshold with available balance and Stripe status (Payouts), and segmented W/L/T record bars with recent form history dots (`W`, `L`, `D`) for live arena matchups (Battle Rounds).
  - Added friendly empty states with themed icons and actionable CTA buttons (e.g. "Start First Battle" routing to `/dashboard/live/battles`, "Upload Music" routing to `/dashboard/music`) instead of empty bars when an artist has zero recorded activity.
  - Added comparative context sublabels to percentage badges (e.g. `vs prev 7 days`, `vs prev 6 mos`, `returning listener rate`, `min $10.00`).
- Streamlined and decluttered the mobile artist dashboard screens (`/dashboard`) with strict 3-card stats rows, live analytics telemetry, and interactive segmented bar charts (`#458`):
  - Created `StatChartCard` (`apps/native/components/dashboard/stat-chart-card.tsx`) featuring animated, selectable touch bars with dynamic value/sublabel previews and bottom segmented pill tabs (Analytics: Streams Growth, Top Tracks, Audience Reach; Finances: Revenue, Direct Tips, Payouts; Live: Battle Rounds, Crowd Votes, Stage Support) with a direct "View All" link.
  - Added section headers directly preceding every interactive chart across Career (`Analytics`, `Finance`) and Live (`Performance`) views.
  - Reordered Career overview into 5 ordered sections: Analytics, Finance (with action buttons directly below chart), Store (physical editions, CDs, vinyl, apparel, posters, and new product creation), Ads, and Workspace.
  - Added typed query hooks in `apps/native/lib/soundkit-api.ts` for live artist analytics and merchandise (`useAnalyticsTimeseriesQuery`, `useAnalyticsTracksQuery`, `useAnalyticsAudienceQuery`, `useArtistEarningsQuery`, `usePhysicalReleasesQuery`, `useMerchDesignsQuery`) connecting directly to canonical Hono RPC endpoints.
  - Added native route `/dashboard/career/merch` (`apps/native/app/(drawer)/dashboard/career/merch.tsx`) and added "Store & Merch" to Career jump navigation.
  - Upgraded `StatsGrid` (`apps/native/components/dashboard/stats-grid.tsx`) to enforce a compact single-row 3-card layout (`[stat1] [stat2] [stat3]`) with optimized typography and density for mobile viewports across Dashboard (`[Tracks] [Projects] [Upcoming]`), Music (`[Tracks] [Projects] [Videos]`), Career (`[Plays] [Followers] [Earnings]`), and Live (`[Record] [Win Rate] [Rooms]`).
  - Added a dismissible Official SoundKit Bio Link card with close `(X)` button on the dashboard home screen (`apps/native/app/(drawer)/dashboard/index.tsx`) persisted via `@soundkit_bio_link_dismissed_v1` in `AsyncStorage`.
  - Decluttered header navigation: removed the intrusive "Exit to SoundKit" top bar button (preserved in the drawer and jump sheet), removed decorative icons before section titles, and removed the redundant quickstart banner.
  - Relocated Upcoming/Calendar events to the dashboard home view under an `Upcoming` rail, and added a direct `Network` team button in the Career artist profile header.
- Overhauled the mobile artist dashboard (`/dashboard`) with quick jump menus, rich overview screens, and direct fan view exit navigation (`#458`):
  - Added `DashboardTopBar` (`apps/native/components/dashboard/top-bar.tsx`) with an "Exit to SoundKit" back pill and "Jump to Section" menu button across dashboard screens, ensuring artists can return to the main fan app (`/(drawer)/(tabs)/(discover)`) without getting trapped in dashboard routes.
  - Added `DashboardJumpModal` (`apps/native/components/dashboard/jump-modal.tsx`) built on `LiquidGlassView` sheets with tactile haptics, section descriptions, and an "Exit to SoundKit (Fan View)" bottom shortcut.
  - Reorganized `/dashboard/create` into 5 organized sections with 3 tactile horizontal button cards each: Music (Track, Project, Video), Live (Battle, Stream, Party), Store (CDs, Vinyl, DVDs), Merch (Apparel, Posters, Accessories), and Community (Open Verse, Ads, Post/Announcement).
  - Transformed `/dashboard/career` from a plain link list into an overview hub with an Artist Profile Overview card (avatar, username, verified badge, email, Edit Profile, Settings shortcut), `StatsGrid` (Total Plays, Catalog Size, Collaborators, Plan Tier), 5 horizontal feature rails (Analytics, Calendar, Workspace, Ads, Finance), and a Jump to Career modal.
  - Transformed `/dashboard/live` from a plain link list into a live arena hub with a Live Arena & Broadcast status card, quick actions ("Start Battle", "Go Live", "Host Party"), `StatsGrid` (Battle Record, Win Rate, Battle Kits, Live Rooms), 5 horizontal feature rails (Battles, Streams, Parties, Battle Kits, Live Stats), and a Jump to Live modal.
  - Added typed query hooks in `apps/native/lib/soundkit-api.ts` for `useBattleRecordQuery`, `useBattleStatsQuery`, `useBattleKitsQuery`, and `useMyLiveExperiencesQuery` wired directly to canonical Hono RPC endpoints.
- Rebuilt all native `/library` screens to full web parity (`#453`): added a reusable TanStack Table-inspired `LibraryDataTable` component (`apps/native/components/library-data-table.tsx`) with live search filtering, sortable column pills, cover play overlays, row actions, and pagination footers; added a multi-source `PlaylistItemsModal` (`apps/native/components/playlist-items-modal.tsx`) supporting staging individual tracks and entire projects before persisting via `/v1/library/playlists`; and wired `/library`, `/library/playlists`, `/library/playlists/[id]`, `/library/saved`, `/library/recent`, `/library/purchased`, `/library/purchased/[purchase-id]`, `/library/watched`, and `/library/settings` to live backend queries and mutations.
- Added web-parity region scopes to the native Discover map (`#445`): the in-map dropdown now lists the same nine scopes as the web app (Global, USA, Canada, Mexico, Africa, Europe, Asia, Latin America, Oceania) instead of nine hardcoded countries, with drill-down via map taps (Europe → France; USA → state).
- Added automatic dismissal to the native region picker sheet: it closes when a country/state is tapped while staying open on scope changes for chained drill-down (Europe → France in one open) (`#446`).

### Changed

- Fixed native card sizing, genre grid layout, and artist/project detail regressions (#443):
  - Replaced `createAnimatedComponent(Pressable)` with React Native `Pressable` in `apps/native/components/cards/card-shell.tsx` and `apps/native/components/genre-glass-card.tsx` so functional `style={({ pressed }) => [...]}` arrays evaluate at runtime, restoring compact card rail sizing (`132px` / `150px` / `240px`) on `/artist/[username]` and `/projects/[id]` and the 2-column Liquid Glass `Browse Genres` grid on `/search` and `/genres`.
  - Fixed `##1` rank formatting and clipped profile header/avatar on `apps/native/app/(drawer)/(tabs)/(discover)/artist/[username].tsx`, added a `NativeStackLayout` under `apps/native/app/(drawer)/(tabs)/artists/_layout.tsx` plus `/artists/list` so the **Artists** bottom tab remains highlighted when viewing an artist profile or filtered directory, and converted "More From This Artist" on `apps/native/app/(drawer)/(tabs)/(discover)/projects/[id].tsx` into a horizontal scrolling `NativeRail` with `TrackCard compact`.
- Converted the native Artists tab (`apps/native/app/(drawer)/(tabs)/artists/index.tsx`) "Rising Stars", "New Artists", and "Top Artists This Month" sections from 5-item vertical lists into horizontally scrolling rails showing the top 20 artists ordered by rank without rank number badges, wired "View All" buttons to a filterable artist directory (`apps/native/app/(drawer)/(tabs)/(discover)/artist/index.tsx` and `/artists/list`) with stat sorting (Rank, Most Followers, Most Weekly Plays, Most Tracks, Name), genre filter, and region filter (#443).
- Upgraded native modals, bottom sheets, and audio player chrome (`GlobalMiniPlayer`, `NowPlayingModal`, `CartModal`, `BottomMenuSheet`, `LibraryBottomSheet`, `RegionPickerSheet`, and action/filter modals) to Liquid Glass styling via `apps/native/components/liquid-glass.tsx` (`expo-blur` system material tints, specular top hairlines, and translucent dark overlays) (#443).
- Aligned native and web auth flows and card designs (`#443`): opened the native app directly into Discover on the 5-minute guest preview (`initialRouteName: "(drawer)"`) with login accessible from the top-right user avatar button or preview limit modal; updated `TrackCard` and Discover track rails (`apps/native/components/cards/track-card.tsx`, `card-shell.tsx`, `discover-section.tsx`, and "More From This Artist" on `tracks/[id].tsx` / `projects/[id].tsx`) to match the web's frameless card design with top-right heart button and clock + `{duration} • {plays} plays` metadata; centered `apps/website/public/brand/logo.png` above login and signup forms on both web and mobile; added Google OAuth (`AuthGoogleButton`) and Face ID / Touch ID biometric login (`expo-secure-store`) to mobile auth; and placed the "I'm an Artist" and "I'm a Fan" role selector cards side-by-side inside the same card frame (#443).
- Fixed Hermes engine crash on native track detail screen: replaced ES2023 `Array#toSorted` with `Array#sort` on the filtered related tracks array in `apps/native/app/(drawer)/(tabs)/(discover)/tracks/[id].tsx`, resolving `Render Error: undefined is not a function` (#437).
- Fixed Cloudflare Turnstile verification on desktop: allowed `TurnstileWidget` to render inside the Electron desktop shell when `siteKey` is configured so that desktop users obtain a valid `X-Turnstile-Token` rather than bypassing client-side and failing server-side authentication (#435).
- Fixed Cloudflare Turnstile in native mobile app WebView bridge: configured `originWhitelist={["*"]}`, enabled DOM storage, and prevented window breakout so that Turnstile challenges run smoothly within the in-app WebView without launching Safari to `challenges.cloudflare.com` (#435).
- Fixed mobile app dynamic track and artist ID screens: migrated routes from unregistered `(explore)` group into the `(discover)` tab stack (`apps/native/app/(drawer)/(tabs)/(discover)/tracks/[id].tsx` and `artist/[username].tsx`) with native Stack layout and back navigation; added route alias `artists/[username].tsx`; safely extracted artist metadata for public catalog tracks preventing `TypeError` on mount and handled not-found states gracefully (#435).

### Added

- Added native shopping cart sheet with item quantities, price totals, and Stripe checkout handoff (`apps/native/components/cart/cart-modal.tsx`, `apps/native/contexts/cart-context.tsx`) with shopping cart header button and badge on Discover and Music tabs (#433).
- Added Location and Push Notification permission prompts during mobile signup onboarding and interactive toggles in `/library/settings` (#433).

- Overhauled the native Expo mobile app UI/UX to match mobile web benchmarks (#410):
  - Strictly enforced dark mode by default (`userInterfaceStyle: "dark"`, dark theme throughout, light mode removed).
  - Added an interactive SVG TopoJSON USA & World map into the region bottom sheet drawer with state-level selection in USA (purple highlight + floating badge), country dropdown, and global reset matching mobile web.
  - Redesigned the `/music` route with location and genre filter dropdowns, catalog shortcut modal, and horizontal scrolling card rails for Top Songs, Projects, Videos, Shop, Communities, and Genres with "View All" navigation.
  - Upgraded My SoundKit (`/library`) and the user avatar menu sheet to a 2-column rounded card grid with circular icons, and built dedicated data table views for sub-routes (`recent`, `saved`, `watched`, `purchased`, and nested project playlist expansion).
  - Redesigned the `/artists` route matching mobile web with ranked leaderboard rows (Rising Stars, New Artists, Top Artists This Month) and Top Artists by Genre rail.
  - Revamped the `/search` route with an Apple Music-style animated search bar, default 2-column "Browse Genres" grid, 250ms debounced input, and floating autocomplete dropdown for artists and tracks.

- Overhauled the mobile app player and Now Playing experience (#412):
  - Built a persistent Apple Music-style audio playback engine (`apps/native/contexts/audio-player-context.tsx`) powered by `expo-audio` with automatic track queueing, repeat mode cycling (off, all, one), non-mutating shuffle, seek position scrubbing, and volume management.
  - Added a floating blurred mini-player card (`apps/native/components/global-mini-player.tsx`) docked seamlessly in `NativeTabs.BottomAccessory` with blurred backdrop (`expo-blur`), artwork thumbnail, title, artist, hairline progress bar, quick play/pause, next track, and Up Next badge count.
  - Created a full-screen Apple Music-inspired Now Playing modal sheet (`apps/native/components/now-playing-modal.tsx`) with 1:1 fluid drag-down-to-dismiss gesture handling (`react-native-gesture-handler` + `react-native-reanimated`), synchronized kinetic lyrics with smooth auto-scroll, interactive timeline scrubber with time elapsed/remaining, tactile transport controls (`expo-haptics`), volume slider, and a slide-over Up Next queue drawer with track reordering and removal.
  - Synchronized track cards (`track-card.tsx`) and track detail pages (`[id].tsx`) to dispatch directly to the global audio player context.

- Shipped the SoundKit Desktop production shell (#417): the Electron app is now a hardened window around the live web app (`https://mysoundkit.com`, overridable via `SOUNDKIT_APP_URL`), making it a 1-1 clone of the web experience — every public route, dashboard, live room, and the Printful merch studio — with no website refactors and no client to keep in sync. The shell locks navigation to `*.mysoundkit.com` (plus the API host used by the better-auth social redirect and Google's OAuth consent screen), hands every other link (soundkit.bio, outbound artist links, `mailto:`) to the system browser, denies all popups except app-origin ones, allows only media/notifications/fullscreen/clipboard permissions, blocks webview attachment, and scrubs Electron tokens from the User-Agent and `sec-ch-ua` so "Sign in with Google" clears Google's embedded-browser gate. Offline and load failures render a bundled dark error page with a retry that returns to the attempted route, downloads prompt a save dialog with a completion notification, `soundkit://` deep links are registered (macOS `open-url` + Windows/Linux second-instance argv) and validated against traversal/encoded input before routing into the window, the window state persists and clamps to visible displays, and the app takes a single-instance lock. App icons (icns/ico/png) are generated from the brand SVG via `pnpm --filter desktop run icons` (Playwright chromium render + png2icons), Forge gained a DMG maker plus bundle ID/protocol registration, and a new `Desktop Release` workflow builds unsigned artifacts for macOS (arm64+x64), Windows (Squirrel), and Linux (deb/rpm/zip) with a `v*` tag publishing a GitHub Release — the offline Playwright shell suite (`pnpm run test:desktop`) gates the build. The Electron dev binary (Electron 44 ships without a postinstall) is fetched by a root `postinstall` script, skipped in CI unless `SOUNDKIT_ELECTRON_BINARY=1`, and the DMG maker's native modules (`fs-xattr`, `macos-alias`) plus `electron` were added to the pnpm `allowBuilds` allowlist. Code signing, notarization, and runtime auto-update are tracked as the follow-up to #417 once credentials exist.
- Native production readiness pass 2 (#420, #421, #422, #424, #425):
  - **Theme (#420):** switched the app to the web's exact dark palette (background `#020202`, cards `#060606`, borders `#212121`, primary `#B8A3FF`) with a repo-wide sweep of legacy grays; moved the library screens inside the tab group so the tab bar and mini-player persist when opened from the avatar menu; fixed the blank region map (explicit onLayout-measured SVG dimensions plus visible shapes and press-in highlight); rebuilt the live hub and card system with page gutters, calibrated rail widths, fluid view-all grid cards, real borders, and Apple-style press feedback (0.97 scale, 120ms UI-thread transition) on every browse card.
  - **Detail pages + genres (#421):** rebuilt `artist/[username]` to ProfileShell parity (cover hero, translucent profile card, verified badge, stats, Listen On / Follow On links, underline tabs with tracks/projects/videos/credits and an Also Featured On rail) and `tracks/[id]` to TrackDetailPage parity (hero with play overlay, Play/Queue/Buy/Save row, Streams/BPM/Key/Runtime chips, Included Files, Also On, More From This Artist, credits); added `communities/[community-id]`, `library/playlists/[id]` with Play All, and `library/purchased/[purchase-id]`; replaced the search 2-column genre cards with a 3-column Apple-glass grid (13 genres, emoji-forward) and built native genre hubs at `/genres/[slug]` (Top/New tracks, Top Artists, battles rails) matching web `/genres/$id`.
  - **Playback (#422):** attached the better-auth session cookie to audio sources so entitled playback works; ported the web guest policy (300s daily meter in AsyncStorage + 'Guest Preview Limit Reached' signup wall that dismisses on sign-in); pre-roll ads via `/v1/ads/serve` with impression/complete events, Sponsored banner, locked transport, and ad-end handoff; redesigned the Up Next queue as a proper sheet (scrim, spring slide-up, drag-to-dismiss with velocity, per-row move up/down/remove); softened the cover art treatment with an artwork↔lyrics cross-fade.
  - **Auth (#424):** wired `authenticatedFetch` into the typed Hono client (React Native ignores `credentials: 'include'`, so every authed query was anonymous); added a full `(auth)` route group — login with redirect support, Artist/Fan signup chooser, credentials form matching web, forgot/reset password, and the complete onboarding flows against the existing `/v1/onboarding/*` endpoints (artist 8 steps with username availability, eligibility routing, rights attestation, plan + layout; fan 4 steps), with step resume and Stripe checkout handoff. Production Turnstile works from the app via a website-hosted `/auth/turnstile-bridge` page solved in a hidden WebView — tokens flow as `X-Turnstile-Token` exactly like web. The React Query cache clears on identity changes so authed queries refetch.
  - **Live (#425):** new `lib/live-room.ts` (typed room state, REST mutations, Durable Object WebSocket with reconnect + polling fallback — Expo Go-safe) and a rebuilt battle room: live status strip, VS stage, vote-share bar, haptic vote commits, rounds scoreboard, and room chat. Mux video playback only streams `public` playback policies directly; signed policies await a token flow. RealtimeKit stage joins (listening parties/streams with camera+mic) are staged for the development-build pass, since `@cloudflare/realtimekit-react-native` requires config plugins and `expo prebuild` (not Expo Go).

- Added Print-on-Demand Physical Merchandise integration via Kunaki XML Web Services (#405): artists can offer Audio CDs, 12" Vinyl, 7" Vinyl, and Video DVDs directly from their project monetize flow. Features enforced price boundaries and artist earnings calculations, Kunaki live shipping rate estimation API (`POST /v1/merch/shipping-quote`), Stripe destination charges with 100% pass-through shipping to protect platform margins, Stripe shipping address capture, automated idempotent fulfillment workflow dispatching to Kunaki's XML order API upon checkout, and storefront physical merchandise purchasing with instant digital downloads.

- Added the Printful merch database schema (M1 of #406): `packages/db/src/schema/fulfillment.ts` defines curated Printful catalog caches (`merch_catalog_products`, `merch_catalog_variants` with per-variant base costs), standalone-first artist `merch_designs` (optional project or track links, per-design `platformFeeBps`, Printful file-library reference, active-design uniqueness per blank/placement/print file), per-variant `merch_mockups` for the async mockup-task queue, isolated per-order `merch_fulfillments` (external-id and Printful-order-id uniqueness) with multi-shipment `merch_shipments` tracking events, and `order_shipping_selections` for the fan's per-provider shipping choice on mixed Kunaki+Printful carts. Shared enums extend additively (`physical_fulfillment_status` gains `printful_processing`, the webhook provider enum gains `printful`), cart and order items gain `merch_design_id` + `printful_variant_id` soft references beside the physical-release columns, and upload intents accept the `merch/` object-key prefix (migration `0065`).

- Added the Printful API v2 client and admin-managed merch catalog (M2 of #406): `lib/printful.ts` is a rate-limit-aware client for `https://api.printful.com/v2/` (Bearer private-token auth, `X-PF-Store-Id` account context, Retry-After-honoring 429 recovery with jittered backoff, RFC 9457 problem-details errors, and a not-configured guard so previews without the production-only binding answer explicit errors), plus typed catalog wrappers for products, variants, per-variant prices, mockup styles, and availability. `lib/printful-catalog.ts` syncs any Printful catalog product into the cache tables on demand — computing conservative default retail bounds from the cheapest variant base cost — with a scheduled sweep that refreshes one stale curated blank per run. Admins get a new `/dashboard/admin` Merch tab with live Printful catalog search and one-click enable, retail-bounds editing, enable/disable toggles, and per-product refresh via `GET/POST /v1/admin/merch`, `PATCH /v1/admin/merch/:id`, `POST /v1/admin/merch/:id/refresh`, and `GET /v1/admin/merch/printful-products`, all gated on admin access. Printful bindings (`PRINTFUL_API_KEY`, `PRINTFUL_STORE_ID`, `PRINTFUL_WEBHOOK_SECRET`) are production-only in alchemy so preview Workers — which share the production database — can never authenticate to Printful.

- Added the Printful merch engine final polish layer (M6 of #406): the merch feature flag (`VITE_ENABLE_MERCH`) is flipped to `true` for production, the earnings breakdown category label now reads "Merch (CD/Vinyl/Apparel)" to cover both Kunaki physical media and Printful apparel in one revenue view, a new `order-tracking.tsx` component renders carrier, tracking number, shipping/delivery dates, estimated delivery, and tracking-event timelines on fan purchase pages, and the soundkit.bio artist profile gains a "Merch" tab that surfaces published apparel designs with photorealistic mockup previews, retail prices, and links to the main site's shop for checkout — completing the fan-facing merch surface across every SoundKit property.

- Added the Printful print-on-demand merch engine architecture and implementation plan (#406): a centralized SoundKit master Printful store (API v2, `https://api.printful.com/v2/`) powering curated apparel merch for musicians — artist artwork-upload design flow with async mockup generation (queue-throttled for the 2-10 tasks/min limit), live `/v2/shipping-rates` quotes at checkout with exact shipping pass-through, draft-then-confirm order lifecycle driven by the durable purchase fulfillment workflow, and HMAC-SHA256-verified webhook tracking. Economics align with the Kunaki physical-media model: 12% platform fee with Printful base cost recovered via the Stripe application fee, so artists net `retail − 12% − base`.
- Rebuilt the native Discover experience (#396): five public bottom tabs (Discover, Music, Artists, Live, Search) on `expo-router/unstable-native-tabs`, a Discover screen with the mobile-web section order (Top Songs, New Releases, Live Battles, Top Artists, Featured Videos, Live Streams, Featured Projects, Listening Parties) driven by real public API hooks and a compact region-selector card (global + eight scopes), a header avatar (single tap opens a library menu sheet, double tap opens `/library`), a Discover tab double-tap menu sheet, an Apple Music-style Search tab with genre grid and live search, public Music/Artists overviews, the library page hosting account + artist dashboard/Settings links, and a global mini-player in the tab bar bottom accessory. Library and dashboard stacks moved out of the tab group, the route manifest/validator now cover the five-tab set, and `expo-av` + `@gorhom/bottom-sheet` were added.

- Added the native Explore and Live browse experience (#394): the Expo app now mirrors the mobile web Explore home — a World/USA TopoJSON map with tap-to-select region focus plus the same eight sections (Top Songs, New Releases, Live Battles, Top Artists, Featured Videos, Live Streams, Featured Projects, Listening Parties), each a section header with View All and a horizontally scrolling rail of themed cards (track, project, video, artist, battle, stream, listening party). Cards and View All navigate to real pages: view-all grids with load-more for /tracks (with featured + per-genre rails), /projects, /videos, /artists, /live/battles, /live/streams, /live/parties, and detail pages fetched by ID for /tracks/[id] (audio playback via expo-audio with progress, restart, and external streaming links), /videos/[id] (expo-video with native controls, mux/external source resolution), /projects/[id] (track list), /artists/[username] (profile + featured tracks), /live/battles/[id] (participants, votes, round status), /live/streams/[id] and /live/parties/[id]. All data flows through the typed `hc<AppType>` RPC client with new hooks for every public endpoint (tracks list/infinite/detail, videos, public projects, artists list/detail/media, battles list/detail, public live experiences, listening parties, genres), relative asset URLs resolved against the production API base, and the route manifest updated to native for the implemented detail routes. The Live tab home shows the same battles/streams/parties rails from the API.

- Added an immersive messenger-style community experience (#401, #403): `/communities` detail pages now render edge-to-edge like the messages route — a compact community header with back navigation to `/communities`, channel tabs that become a settings toggle on mobile, internal pane scrolling instead of page scroll, and a chat rebuilt around messenger bubbles (own messages right-aligned with primary background, relative timestamps, auto-scroll, pill input with a circular send button). `/dashboard/community` gets the same treatment with the app sidebar auto-collapsed, opens on the members tab where moderation lives, keeps the back chevron to the community's public page, and its settings dialog now edits community name, description, and genre in place — not just the monthly price. The floating chat bar now hides on every chat surface (messages, community pages, battle rooms).
- Added community membership visibility on browse: cards show Owner/Joined badges, and the browse page gains a "Your communities" rail at the top when the viewer belongs to any.

- Added an Instagram/Slack-style full-viewport messenger to the web dashboard (#399): `/dashboard/messages` now renders edge-to-edge between the header and viewport bottom (the dashboard layout detects the route and drops page padding, switches to a full-height flex shell, and hides the mobile nav), with the desktop app sidebar auto-collapsed while messaging and restored on exit, and the active thread kept in the `conversationId` URL search param so refresh and back navigation preserve it.
- Added conversation-list previews: the server's conversation summaries now include `lastMessageAt`/`lastMessageBody`/`lastMessageSenderId` (fetched via a single Postgres `DISTINCT ON` pass over the user's conversations), so list rows show the latest message snippet ("You: …" for your own messages) with relative timestamps, unread-count pills, and an unread-only filter toggle.

- Added responsive WebP image derivatives for media (#371): the media-processor container gained a `/v1/render-image` endpoint (FFmpeg `libwebp`, never upscales, strips metadata) and the API serves `.{320|640|1280}w.webp` variants of original media objects stored beside them in R2. Derivative keys authorize against their base key on the `/media/*` route; a missing derivative redirects to the original while scheduling generation for the next request (`waitUntil`), so images always render. `AppImage` now builds a `srcset` from the derivative convention for SoundKit media URLs (defaulting to `loading="lazy"`, with extension-less/third-party sources keeping their existing rendering), and an admin endpoint `POST /v1/admin/media/backfill-image-derivatives` pre-generates derivatives for existing artwork (explicit `objectKeys` batches or keyset-paginated auto mode across profile avatars/headers, track artwork, and project covers). Publicly authorized media (profile media, artwork on public tracks/projects, open-verse previews) is now served with `Cache-Control: public, max-age=31536000, immutable` instead of `private, max-age=0` — content-addressed keys are never reused, so this is safe — while owner-only access keeps private headers.

- Added the anonymous HTML edge cache to the bio worker (#386): the proven main-site pattern (Workers Cache API, 120s TTL, `ctx.waitUntil` background fill, and the Node-runtime `caches` guard so the vite dev server and other Node harnesses render live) now covers soundkit.bio HTML navigations, which are session-free — better-auth's SameSite=Lax cookies never reach the cross-site origin and the handoff token lives in client-side localStorage — so cacheable GETs skip the ~1.1s SSR re-render the bio previously paid on every request.

- Added an `Infra Maintenance` dispatchable workflow (#363): `audit-v1-workflows` (read-only report of every Cloudflare Workflow definition with per-definition queued/running/paused + errored instance counts and a delete-safety verdict — for draining the orphaned flat `soundkit-*` v1 definitions) and `set-r2-secrets` (publishes the four R2 deploy keypairs from the v1 state store as GitHub repository secrets when a `SECRETS_WRITER_TOKEN` PAT with Secrets: write is provided, after which the per-deploy bootstrap skips itself and the v1 state store can be retired).

- Added a leaked-preview-resource sweep (#360): `scripts/cleanup-leaked-previews.mjs` deletes soundkit `pr-<n>` workers, queues, custom domains, and R2/D1 instances whose PRs are closed (dry-run by default, `--apply` to execute; unwires queue consumers first because a consumer worker and its queue each block the other's deletion), and the `Destroy Preview` job runs it best-effort (`continue-on-error`) after every stage destroy so future partway-failed deploys cannot accumulate. PR-state verification fails closed — a `gh` auth/rate-limit/network failure skips the resources instead of deleting them — and the sweep never logs the account id (CodeQL `js/clear-text-logging`). The initial run removed 187 leaked resources from 12 closed PRs, including the 94 leaked queues that intermittently broke queue adoption for preview deploys.

- Added in-house stem separation + lyric transcription (#257): Demucs `htdemucs` vocals/instrumental separation in a zero-internet Cloudflare Container (`apps/stem-separator`, `standard-3`) and Cloudflare Workers AI transcription (`@cf/openai/whisper-large-v3-turbo`, single model for all tracks, language auto-detect) from a bounded 16 kHz mono preview with exact word timings and VTT fallback into timed lyric lines. Enrichment auto-queues on every track settle/finalize and project-track upload (no premium gate, `enrichLyrics` now opt-out), backfill and admin sync (`POST /v1/admin/audio-diagnostics/sync-lyrics-stems`) run quiet with no lyric notifications, backfill/admin eligibility is computed from real v2 stem + machine-lyric outputs, the Lyrics tab shows model/stem badges with smart retry (reuses both vocal and instrumental stems; retries restart lyric-less runs), and StemSplit submission/polling/webhook processing was removed (route kept as a deprecated no-op).

- Added song-first semantic search (P0+P1 of #242): chunked lyric embeddings with max-to-song rollup and matched-snippet evidence, enriched track index text (artist/genre/tempo/key), hash-gated reindexing, lyrics backfill coverage, scored + threshold-gated results, visibility-scoped hydration (titles/covers/artists/snippets), and a rendered AI Matches UI replacing raw ID slugs.
- Added geo-powered semantic search (P2 of #242): `state`/`scope` params, deterministic NL query parsing (states + entity intent with graceful fallback), concentric local/neighbor/national ranking with boosts, header-region implicit scope, and a region picker with Near-you/Nationwide grouped AI Matches.
- Added vector hardening (P3 of #242): explicit `vector` extension plus HNSW cosine index on `search_embeddings` (migration `0061`, additive).
- Added audio-native embeddings (P4 of #242): Gemini multimodal audio vectors stored alongside text (`model:audio` suffix, no schema change), gated pipeline hook (off by default), weighted text+audio fusion via `?fuse=`, and an admin spike harness (embed up to 5 tracks, rank per probe word) plus audio-vector indexing controls.

- Added ads Slice 1: `house` billing with wallet-free backfill serving, campaign submit-for-review flow (entity-targeted campaigns auto-approve, uploads go to admin review with approve/reject), entity-targeted campaigns (track/project/video/battle/stream) with `sponsored_queue`, `featured_rail`, and `battle_boost` placements, and premium-aware battle hydration on serve (`requiresPremium` + upgrade URL + timing labels).
- Added ads Slices 2–5: battle spots (uniform promo copy, OpenAI TTS audio renders cached in R2, `BattleBoostCard` with Watch now / Save-for-later queue actions / premium upgrade CTA on live + upcoming pages), creation studio (`AdCreativeUploader` with duration validation + inline MediaBunny trim, 2-click `PromoteTrackCard`), subscription deal windows on house ads (`endDate`), and the fairness engine (self-exclusion + waivable same-genre conquest protection + rivalry toggle).

- Added a SoundKit Bio launch email with personalized `https://soundkit.bio/{username}` links, first-playable-track delivery, and a matching share card on the main artist dashboard home.
- Added an admin Audio Diagnostics lab (`/dashboard/admin` → Audio tab): select up to 25 library tracks, run playback-resolution, derivative loudness/true-peak, normalization-gain, and master-headroom tests as a background job with progress polling, per-track pass/warn/fail evidence, and an in-app completion alert.
- Added music-player recovery: same-track reload guard (re-setting an identical stream no longer restarts playback) and a media-error listener that retries once before surfacing a failure toast.
- Added `media_playback_asset_resolved` logging to the guarded playback route so normalized-derivative vs legacy-fallback playback share is quantifiable.

- Added region-ranked Bio artist discovery with cursor pagination, on-demand profile media loading, immutable public profile-media caching, and explicit image dimensions/lazy loading.
- Added SVGL authentic brand icons (`SpotifyIcon`, `AppleMusicIcon`, `YoutubeIcon`, `InstagramIcon`, `TikTokIcon`, `TwitterIcon`) for platform and social links on Bio profiles, tracks, and projects.
- Added dynamic 1200x630 Track OpenGraph SVG card generation endpoint (`/v1/tracks/:trackId/og-image` and `/v1/tracks/og-image`) with creator branding, genre tags, and waveform graphics.
- Added social link-in-bio platform referral breakdown (Instagram, TikTok, X, YouTube, Direct) to the Bio dashboard overview, relocating regional listener discovery to `/dashboard/analytics`.
- Embedded live artist/track/project search directly into the Bio dashboard header and centered navbar search across desktop and mobile.
- Added dynamic branded Battle Open Graph SVG generator endpoints (`/v1/battles/:battleId/og-image` and `/v1/battles/og-image`) featuring SoundKit Premium branding, dual-producer avatar rendering with fallback badges, fiery VS emblem, and high-converting battle headlines.
- Added public battle SEO endpoint (`/v1/battles/:battleId/public`) and client loader (`loadPublicBattleSeo`) with dynamic SSR Open Graph/Twitter meta tags and BroadcastEvent structured schema on `/live/battles/:id`.
- Added state-level region breakdown aggregation and telemetry to `/v1/analytics/locations` with verified play counts, listener attribution, and US state name resolution.
- Added authenticated Bio dashboard adapters for real analytics, earnings, seller status, and fan-tip data, plus a server-backed artist tip history endpoint at `/v1/payments/tips`.
- Added the responsive Bio creator studio with shared desktop/mobile navigation, canonical `https://soundkit.bio/{username}` links, Bio-scoped analytics, profile playback telemetry, and authenticated Recently Played history.

### Fixed

- Fixed native map and location selector UX (#433): repositioned the status legend to the bottom-right corner and region badge to the top-right corner to stop covering Alaska on the USA map, wrapped dropdown menu options in a bounded scrolling container to prevent dropdown bleed, and calibrated map projection scale/center for Canada, Mexico, Europe, Asia, Oceania, Africa, and Latin America.
- Fixed native audio player issues (#433): removed the autostart behavior on launch by initializing `currentTrack` to null, added an explicit dismiss button to close active playback, centered the mini-player with balanced padding, and removed redundant "SoundKit" eyebrow text above Discover.
- Fixed Discover card navigation and genre displays (#433): wired Discover cards to dynamic ID routes (`/tracks/[id]`, `/artist/[username]`, battles, streams, videos, parties, projects), rendered full-sized centered emojis on genre cards when no custom cover art exists, and updated `GenreGlassGrid` to a 2-column web-parity grid.
- Tailored track ID detail page (`/tracks/[id]`) to 1:1 web parity (#433): centered hero cover art with play overlay, Single type pill, uppercase typography, Play / Queue / Buy / Heart action bar, Runtime section, Included Files list with download actions, More From This Artist horizontal rail, and songwriting credits.
- Fixed native cart checkout and track detail Buy button visibility (#433): native checkout now syncs local items to the server cart via `POST /v1/cart/claim` before creating a Stripe checkout session, uses a valid UUID for checkout idempotency, and renders the Buy button for purchasable tracks with server price label and cent amounts.
- Fixed the desktop release pipeline's Linux and Windows builds (#417): the `Desktop Release` workflow now pins `shell: bash` for every step (the bash bootstrap previously ran under PowerShell on Windows runners and died immediately); the deb/rpm makers pass explicit `options.bin`/`options.name`/`options.productName` (`soundkit-desktop` / `SoundKit Desktop`) because electron-installer-common otherwise derives the binary path from the package.json name ("desktop"), failing the deb build with "could not find the Electron app binary" and shipping an unusable `/usr/bin/desktop` package had it succeeded; the rpm maker passes `license: "Proprietary"` because rpmbuild rejects a spec without a License field; and the Squirrel maker passes `authors: "Rocktown Labs"` (with the author added to the desktop package metadata) because NuGet rejects a nuspec without an Authors field — both of which were missing from this private package.

### Changed

- Replaced the scaffold v0 icon in the desktop app with the authentic SoundKit brand logo (`logo.png`) inside a black squircle (`apps/desktop/scripts/build-icons.mjs`, `apps/website/public/icon.svg`) (#433).
- Hardened desktop Turnstile authentication with server-side `DESKTOP_AUTH_SECRET` verification, removing spoofable unauthenticated client headers (#433).
- Renamed the desktop app to **SoundKit** (#417): the product name, executable (`soundkit`), Linux package/binary (`/usr/bin/soundkit`), and installer filenames (e.g. `SoundKit-0.2.1-arm64.dmg`) all drop the "Desktop" suffix, with the desktop version bumped to 0.2.1 so the renamed artifacts are distinguishable from the 0.2.0 builds.

- Upgraded the native app to Expo SDK 57 and wired it to the production API (#392): all Expo-managed packages moved to SDK 57 expected versions (expo ~57.0.27, expo-router ~57.0.25, react-native 0.86.3, react-native-worklets 0.10.1, react-native-reanimated 4.5.1, plus the expo-* modules), so the app now runs against the installed Expo Go (SDK 57) instead of failing the version gate. react/react-dom stay on the workspace 19.2.7 override that protects web SSR (#356) — the remaining expo-doctor patch note is intentional and documented. `apps/native/.env` now sets `EXPO_PUBLIC_SERVER_URL=https://api.mysoundkit.com` (mirroring the web `VITE_SERVER_URL`), so the Explore tab's typed `hc<AppType>` RPC client fetches real production tracks. Fixed a pnpm stale-peer cycle the upgrade exposed: expo@57's optional peers `@expo/dom-webview`/`@expo/metro-runtime` kept resolving to leftover SDK 55 instances from the lockfile (they self-perpetuated through peer-suffixed snapshot keys); the lockfile was pruned of the stale instances and the transitives are pinned to `~57.0.1`/`~57.0.16` via workspace overrides, matching existing practice for `hono`/`vitest`. Native type-checking moved to TypeScript ~6.0.3 (SDK 57's expected major) with `@types/node` declared and `"types": ["node"]` in the app tsconfig (TS 6 no longer auto-discovers hoisted ambient `@types` past the package boundary, which broke `scripts/validate-route-manifest.ts`), and `TabBarIcon`'s color prop now accepts `ColorValue` per the react-native 0.86 tab-bar typings.

- Changed the Playwright browser suite to one retry per test (#386): every hard failure in its CI history (battle chat presence, artist-setup-guide phases) has passed on rerun with identical code, and the suite runs against an on-demand vite dev server on shared CI machines where heavy live surfaces (WebSocket chat rooms, streamed battles) intermittently miss strict actionability budgets on first load. A genuine regression still fails twice. The real-backend suite (`SOUNDKIT_REAL_E2E=true`, which creates production records) is excluded and never retries.

- Changed the Cloudflare Turnstile widget on the login, signup, and forgot-password forms to render after the input fields — directly below the password field on the credentials form — instead of floating above the form before the user has typed anything (#386). The token check and widget config are unchanged.

- Improved PageSpeed/Lighthouse scores for the web app (#366): stopped eagerly loading Stripe.js — `loadStripe()` ran at module scope in `live-tip-button.tsx`, and because the TanStack Start code splitter hoists that module into the shared entry chunk, every visit (including the explore homepage) downloaded and executed the full ~900KB Stripe suite (stripe.js + controller + shared + iframes) and set its third-party cookies. `@stripe/stripe-js` also injects its 256KB script at _import_ time (#368), so the fix is a full lazy split: the tip dialog now lives in `live-tip-dialog.tsx`, rendered via `React.lazy` only after the first Tip click, making it the only place Stripe packages are imported — nothing Stripe-related executes or downloads until a user starts a tip. Removed the automatic geolocation permission prompt on the first explore homepage visit (the explicit "use my location" button remains), fixing the Lighthouse `geolocation-on-start` failure. Added a `public/_headers` file so content-hashed `/assets/*` files are served with `Cache-Control: public, max-age=31536000, immutable` instead of the Workers Assets `max-age=0, must-revalidate` default. Added `scripts/fix-zone-challenges.mjs` to diagnose and fix the Cloudflare-side cause of the failing PageSpeed runs: the zone challenges datacenter/"likely automated" traffic (Bot Fight Mode on the Free plan cannot be skipped by WAF rules), so every `api.mysoundkit.com` fetch from PageSpeed Insights/Lighthouse returns a 403 challenge with no CORS headers and the homepage renders empty while retrying ~4x per endpoint — the script disables Bot Fight Mode via `PUT /zones/{id}/bot_management` and adds idempotent WAF skip rules (Security Level + Browser Integrity Check) for public GET API endpoints and `/assets/*`.

- Migrated infrastructure from Alchemy v1 to Alchemy v2 (#261): `packages/infra/alchemy.run.ts` is now an Effect-based `Alchemy.Stack` (`alchemy@2.0.0-beta.79` via pnpm, plus `effect`/`@effect/platform-node`). All physical resource names are pinned for zero-downtime adoption (`pnpm alchemy deploy --adopt`, preview stages first). Notes: workflow definitions are recreated under v2-derived names (old `soundkit-*` definitions linger until cleaned up), R2 S3 upload keypairs move out of Alchemy into deploy-time secrets (`CLOUDFLARE_ACCESS_KEY_ID`/`CLOUDFLARE_SECRET_ACCESS_KEY`, `RECORDINGS_ACCESS_KEY_ID`/`RECORDINGS_SECRET_ACCESS_KEY`) — bound optionally for non-production stages (upload routes answer "not configured" without them) and hard-required in production; CI exports them for each deploy from the v1 state store via `scripts/ci/seed-v2-r2-secrets.mjs` until they are set as repository secrets, the v1 `placement: { region }` (no `mode`) is dropped in favor of Cloudflare defaults, and the v1 TanStackStart vite plugin is removed (v2 builds via `Cloudflare.Website.Vite`).

- Streamed OpenAI battle-spot TTS audio directly into R2 instead of buffering the full response in Worker memory (#277).
- Replaced the Recharts namespace import in `chart.tsx` with named imports to improve tree-shaking (#278).
- Lazy-loaded the global `MusicPlayer`, `FloatingChatBar`, `BattleQueueCta`, and `BattleReturnMonitor` widgets in `AppProviders` to keep them out of the initial web entry chunk (#280).
- Updated track and project detail pages to conditionally render external streaming links only when uploaded by the artist, replacing generic search fallbacks with authentic SVGL brand buttons.
- Revamped Bio creator analytics (/dashboard/analytics) by replacing the cross-artist directory with state-level playback metrics, interactive territory leaderboards, and social/platform referral tracking (Instagram, TikTok, X, YouTube, Direct).
- Moved artist profile Share button out of inline action rows into an independent top-right aligned action on the profile card.
- Standardized container width and margins to `max-w-7xl` across artist profile, track detail, and project detail routes to align with the main site layout.
- Updated `View Bio` button in the dashboard shell to route directly to `/${username}` instead of the root.

- Updated live battle share messaging across the dashboard and explore rooms to `"Watch {artist/producer1} battle {artist/producer2} live on SoundKit Premium"`.
- Aligned SoundKit Bio meta tags and share copy across `$username.tsx`, `projects/$id.tsx`, `videos/$id.tsx`, and `live/$id.tsx` to possessive phrasing (`Check out {name}'s SoundKit bio`) and platform attribution (`Stream ... on SoundKit`), clarifying that `soundkit.bio` is an accessory to the main web app.
- Standardized Bio domain to `soundkit.bio` (with `www.soundkit.bio` alias), removing legacy `bio.mysoundkit.com` references.

### Fixed

- Fixed the bio's session detection for signed-in users (#386): better-auth's `SameSite=Lax` session cookies are never sent cross-site, so the #384/#385 SSR session loaders always resolved null — signed-in users saw the discovery hero and a signed-out nav despite carrying a valid handoff token. Client-side session checks are restored on the home page and nav, gated on the handoff token in `localStorage` so anonymous visitors still make no session request at all (the errors-in-console Best-Practices fix is preserved), and the root/home loaders plus the `session.functions` serverFn are removed — they added an API roundtrip to every SSR render for a result the request headers could never supply.

- Fixed #360: preview (`pr-<number>`) destroys tried to delete the shared production `soundkit-media` R2 bucket because the bucket's physical name is identical in every stage — the destroy failed with `BucketNotEmpty` (and would have deleted production media if the bucket were ever empty) and left later-ordered stage resources leaked in the account. The bucket now carries a `RemovalPolicy.retain` on every non-production stage, so preview destroys drop the state row without touching the bucket and complete cleanly.

- Fixed the SSR edge-cache session gate on the web app (found by the #388 review): the cookie pattern matched only `better-auth.session_token`, but better-auth emits `__Secure-better-auth.session_token` in production (dynamic baseURL protocol "https" enables the secure-cookie prefix), so the gate never matched and a signed-in visitor's navigation was treated as cacheable anonymous HTML. The gate now bypasses caching on any better-auth cookie — session, csrf, or plugin cookies — with or without the `__Secure-`/`__Host-` prefix (#388).

- Fixed a master-only SSR crash (all routes 500 with `Cannot read properties of null (reading 'useEffect')` from `QueryClientProvider`) introduced by the #262 lockfile regen: `@tanstack/react-query` deduped its `react` peer against a nested `react@19.2.0` while the apps use `react@19.2.7`, giving every page two copies of React. `react`/`react-dom` are now pinned via pnpm overrides so peers can never resolve to a second copy (#356).
- Patched `@distilled.cloud/cloudflare` (pnpm `patchedDependencies`) so the Cloudflare List Queues operation paginates: it was declared single-page, so Alchemy v2's queue adoption only saw the first page of the account's queues and failed with `Queue "…" already exists but could not be found` for any stage whose queues fell beyond it (rebased #260/#279 preview deploys). Added `page`/`perPage` to `ListQueuesRequest` and switched `listQueues` to page-mode pagination, mirroring `listSubscriptions` (#361).
- Fixed the Alchemy v2 migration's deploy failure (#262): the stack main effect yielded the image-backed container declarations (`media-processor`, `stem-separator`) as runtime instance tags, which are only provided by `Containers.layer(...)` in dev/runtime contexts — `alchemy deploy` failed at stack open with `Service not found: Container<...>`. The stack now yields the deployable `.Application` ContainerApplication resources, verified by reproducing the stack-open failure locally (pre-fix) and a clean 27-resource stack open (post-fix).
- Fixed the Alchemy v2 migration's non-interactive CI deploy failure (#262): the production, preview, and preview-cleanup jobs now pass `--yes`, because Alchemy v2 asks for plan approval and aborts with `Cannot prompt for approval in a non-interactive terminal` when no terminal is attached — every preview deploy resolved its plan and then failed on all three retries.
- Added HMAC signature verification to the `/v1/webhooks/battle-service` endpoint using `BATTLE_BOT_SECRET`; unsigned or invalid requests are now rejected.
- Enforced account-level bans in the session middleware: banned users receive a 403 on all `/v1/*` and `/media/*` routes.
- Required a verified email address before automatically promoting admin-email matches to the `admin` role.
- Hardened auth and transport security:
  - Restricted CORS allowed origins to SoundKit-controlled `*.mysoundkit.com` / `*.soundkit.bio` hosts, removing wildcard `*.pages.dev` and `*.workers.dev` patterns.
  - Restricted Better Auth trustedOrigins and allowed auth hosts to the same SoundKit-controlled domains.
  - Made Turnstile verification fail-closed in production unless explicitly disabled via `TURNSTILE_DISABLED`.
  - Signed live-room Durable Object identity claims with `BETTER_AUTH_SECRET` so the DO no longer trusts raw internal headers for role/user identity.
  - Added a dedicated `MEDIA_SIGNING_SECRET` binding; media URL signatures prefer it over `BETTER_AUTH_SECRET`.
  - Removed password-reset and email-verification tokens from auth email logs and Resend idempotency keys, replacing them with SHA-256 hashes.
  - Added a security-headers middleware (HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy) to the API.

- Fixed preview Workers from registering scheduled jobs or running scheduled side effects, upgraded Better Auth/Hono/upload-parser security dependencies, batched track/project summary enrichment queries, and added the Better Auth 1.7 team schema migration (#259).
- Reduced browser smoke-test runtime noise by making Stripe Connect SSR-safe, deferring development devtools until client mount, recognizing local RealtimeKit fallback tokens, preventing post-unmount media updates, using compatible notification auto-indexing, and replacing the invalid Mux fixture playback ID.
- Fixed recurring production track and live query hangs by scoping PostgreSQL pools to HTTP, queue, and scheduled Worker events, disposing clients after event background work, and bounding Hyperdrive connection and query waits.
- Fixed production database query starvation by reusing Hyperdrive clients instead of rotating the pool client after every query, retrying transient wrapped database errors, and indexing live queue, live discovery, project-cover, and track-project lookups.
- Fixed Bio tip Checkout failures caused by Stripe Managed Payments conflicts and hide Tip actions until an artist has enabled charges, payouts, and completed onboarding.
- Fixed artist profile `Share` button positioning by nesting it cleanly within the right-aligned action flex column, eliminating absolute overlap with `Full Profile`.
- Fixed mobile navigation tabs obstruction on Bio dashboard by dynamically adjusting tab offset and scroll padding when the bottom audio player is active.
- Removed irrelevant cross-artist queries (`loadRegionArtists`) from private creator analytics on SoundKit Bio, replacing them with the artist's own state audience breakdown and platform referrals.
- Fixed Bio dashboard traffic breakdown by connecting real playback discovery sources (`loadBioAnalyticsSources`), removing placeholder dummy data, and providing an authentic zero-state link copy CTA.
- Added responsive Bio navigation with a full-width mobile search row, mobile-safe autocomplete, centered artist profile hero content, and direct dashboard routing for claimed artist accounts.
- Added full multi-step artist onboarding (credentials, creator roles, eligibility, handle availability check, genre, streaming/social links, rights attestation, and plan selection) to `apps/bio`, completing into an empty artist dashboard that directs creators to finalize setup on SoundKit Web.
- Added full multi-step fan onboarding (credentials, handle, location, favorite genres, plan selection) to `apps/bio`, completing into the home exploration route.
- Synchronized SoundKit brand assets and favicons (`soundkit-mark.svg`, `soundkit-wordmark.svg`, `favicon.ico`, social cards, and webmanifest) into `apps/bio`.
- Added server-authoritative playback qualification, anonymous session-token tracking, organization Premium reward funding, Premium live-host enforcement, format-aware ad eligibility, aligned annual Premium pricing, and Payments-tab guidance.
- Added the initial SoundKit Desktop Electron Forge app with a secure local renderer/preload boundary and Turbo/pnpm workspace integration.
- Added the native mobile navigation shell with themed Explore, Library, Live, and Dashboard tabs, menu destinations, nested stacks, and branded placeholder screens for the planned mobile routes.
- Added dedicated SoundKit.bio (`soundkit.bio`) artist link-in-bio platform with live artist autocomplete search, full multi-region interactive map supporting global, national, and US-state views, condensed `/tracks/$id` detail pages with Spotify, Apple Music, and YouTube outbound streaming links, artist claim onboarding, dialed-in artist dashboard sub-routes (`/dashboard`, `/dashboard/analytics`, `/dashboard/payments`), fan signup and session library (`/library`), and persistent docked audio player with MediaSession playback controls.
- Added standalone SoundKit artist pages with cross-domain auth handoff, guarded track previews, Stripe Embedded Checkout tipping, metadata, and safe external links.
- Added session-aware Bio navigation, normalized real API payloads, persistent queued playback controls, and `/projects/$id`, `/videos/$id`, and `/live/$id` detail routes with canonical metadata and SoundKit handoffs.

### Fixed

- Fixed Bio dashboard summaries and analytics/payment pages so they use server data with loading, error, and empty states instead of placeholder metrics.
- Fixed mobile Bio horizontal overflow caused by the desktop header/search layout and removed the external SoundKit navigation CTA.
- Refined SoundKit Bio (`apps/bio`) regional map discovery to query `/v1/artists` with `category=top` and properly parse array payloads, fixing empty results when filtering by regions like Arkansas.
- Removed gradients, radial backgrounds, and decorative blur glow blobs across SoundKit Bio in favor of a sleek, flat dark theme matching `apps/website`.
- Redesigned media items (`BioTrackCard`, `BioProjectCard`, `BioVideoCard`) from bordered box cards to frameless components matching the web app.
- Condensed artist profile header on SoundKit Bio with compact avatar, cover banner, typography, and clear action buttons.
- Fixed Claim Account CTAs to route to internal artist signup rather than external 404 links.
- Fixed public web artist profile card alignment on `apps/website` so track, project, and video grids align cleanly to the start (`justify-start`) directly beneath section headings without blank desktop indentation.
- Added authenticated live music review controls with manual Now Playing, linked StreamBot chat entities, replaceable hashed OBS overlay tokens, transparent read-only overlays, and SQLite-enabled Durable Object integration coverage.
- Added authenticated, live-only on-page tipping for public streams, listening parties, and battles with Embedded Checkout and equal battle allocations.
- Added an integrated dashboard floating navigation with setup-guide views, responsive placement, and accessible unread-message badges.
- Added centered public artist profile media grids, three-column mobile track previews with up to nine items, and section-level View all tab navigation.
- Added a responsive onboarding exit dialog with Finish later and Log out actions, including deletion of unfinished onboarding progress before sign-out.
- Added artist and fan onboarding plan comparisons with explicit included features, limits, and side-by-side layouts.
- Added project-detail library pickers for selecting uploaded concepts, beats, and masters from existing releases, with multi-select attach actions and direct-upload fallbacks.
- Added artist-first collaborator credit selectors for new tracks and projects, with explicit writer-only, artist-plus-writer, and producer choices.
- Added project collaboration workspaces with accepted-only access, 24-hour proposals, optimistic `/collab` commands, typed attachments, beats/concepts, versioned assets, master-to-track processing, release readiness checks, publication propagation, project slugs, shared artwork, credits, and public project discovery.
- Added project cover naming as `{project-name}-cover.{ext}` and a project-assets upload path that stores beats and concepts directly until a master is selected.
- Added activity-aware battle replay status, published-only Recent Replays discovery, replay video links, read-only ended-battle states, and durable RealtimeKit recording publication with retry-safe association to battles.
- Added concise BattleBot round, vote, readiness, result, and no-show status messages without per-vote chat spam.
- Added a shared route-aware floating `[Nav | Chat]` utility with synchronized dashboard messaging, mobile-safe mini-player defaults, and global presence indicators in battle chat.
- Added presence and messaging regression coverage for Durable Object heartbeats, reconnect state, cross-surface conversations, and responsive player behavior.
- Added accessible video comment mentions with username autocomplete, server-validated public targets, mention notifications that respect recipient preferences, and nested replies with parent context.
- Added a separated artist listening-party room at `/dashboard/live/parties/join/:roomId/artistview` with RealtimeKit camera/microphone controls, artist chat, synchronized playback/repeat controls, and a public viewer room that stays media-free until the party is live.
- Added live-room notifications for hosted listening parties so artists can jump from the global live-room popup into their authenticated artist room when the party starts.
- Added RealtimeKit meeting provisioning and live-experience records for scheduled listening parties, keeping party status, audience counts, discovery, and room state synchronized.
- Added per-round artist readiness with timer fallback, private Battle Kit track status and next-song selection, tie-aware battle results, and ranked-versus-practice participation records in the artist dashboard.
- Added an authenticated artist battle room at `/dashboard/live/battles/join/:roomId/artistview`, with artist-scoped waiting-room chat, Battle Kit/readiness controls, reconnect-safe media, and admin-only outcome controls.
- Added a branded “You Ducked the Smoke” transactional email template and idempotent notification flow for ducked, forfeited, platform-canceled, and viewer battle outcomes.
- Added a shared frameless public card system for media, creators, projects, communities, and live discovery, with demand-ranked battle Featured rails and data-driven genre rail visibility.
- Added a push-first public battle directory over a Cloudflare Durable Object WebSocket, with a 30-second query refresh as a recovery path for missed updates.
- Added battle readiness, explicit BattleBot starts, cancellation reason flows, ducked/no-show outcomes, in-progress forfeits, and battle lifecycle stats without rating changes for canceled or ducked battles.
- Added in-app and transactional email notifications for artists who are marked ducked, plus live-route exit guidance and bottom-sheet profile previews.
- Added artist and BattleBot chat identity metadata with gold artist highlights and accessible purple BattleBot messages.
- Added artist battle waiting-room preparation controls with battle-format-scoped Battle Kit selection, lineup previews, and server-persisted kit locking before a scheduled battle opens.
- Added RealtimeKit battle media stages with browser camera/microphone publishing, responsive two-artist video tiles, BattleBot-managed stage and microphone permissions, reconnect handling, and lazy meeting creation for existing battles.
- Added persisted battle camera/microphone device setup, ranked artist matchup labels, branded battle backdrops, and a global pre-start return monitor for artists who leave before the match opens.
- Added owner-scoped video detail analytics at `/dashboard/videos/:id`, first-party Mux playback view sessions, watch-depth charts, and privacy-safe country/Premium regional audience breakdowns.
- Added canonical dashboard and Explore navigation with compatibility redirects, plus public community discovery and a TanStack DB-powered artist community experience with free/paid membership, chat, posts, member roles, bans, and creator moderation.
- Added mechanical OpenAPI-to-Hono RPC parity checks, typed website/native API consumers, semantic-search and embedding operations, track recovery, and a validated Expo route manifest with explicit Explore, Library, Live, and Dashboard tab ownership.
- Added an Admin Open Verse catalog with raw legacy/media health, owner and track context, request/submission counts, and confirmed cleanup that preserves underlying tracks.
- Added scoped Explore map geographies: continental views now render only their own countries, while North America retains detailed US states with clickable Canada and Mexico outlines.
- Added global onboarding location autocomplete with Google Places (New), normalized city/region/country persistence, accessible custom suggestions, and a no-key manual fallback for local/test environments.
- Added separate Explore map scopes for USA, Canada, and Mexico, with legacy North America state migrated to USA and tighter Europe framing for northern-country visibility.
- Added production-ready regional discovery across tracks, videos, projects, artists, battles, creator streams, and listening parties, with real country/continent/US-state server filters, URL-backed Live destinations, Canada/Mexico map coverage, selected-area map zoom, and locally bundled geography assets.
- Added Admin genre and regional catalog operations: every canonical/custom genre now shows track, video, project, battle, party, and Open Verse usage; admins can add genres such as Battle Rap; and regional coverage reports surface member/upload inventory plus missing location data.
- Added short-lived Cloudflare Cache API caching for an explicit allowlist of invariant public catalog GETs, with canonical keys, CORS-safe storage, credential/private/live exclusions, and observable HIT/MISS/BYPASS headers.
- Added an expand-first upload-intent lifecycle that reserves R2 object ownership at signing, protects registration from cross-user/entity reuse, marks track/project/profile/message/ad media complete, deletes expired incomplete uploads, and reconciles every R2 listing cursor plus legacy registrations.
- Added admin moderation powers: administrators can delete an Open Verse listing (with its access requests and submissions) from the listing detail page, and delete user accounts from the admin Users panel via the better-auth admin plugin.
- Added public artist portfolio media with Feed, Tracks, Projects, Videos, and Credits tabs, including accepted performing collaborations in Also Featured On sections and accepted songwriting, production, and engineering credits.
- Added grouped credit displays: profile Credits tabs show Performance, Songwriting, and Production sections using visual media cards, and track detail pages list credits as role-labeled rows (Artist, Vocals, Written by, Produced by, Engineering) under the same groups.
- Added Open Verse closing automation: a cron sweep closes listings at their `closesAt` deadline, notifies owners and submitters, and sends a 24-hour closing-soon reminder to the owner.
- Added durable `PurchaseFulfillmentWorkflow`: Stripe webhook marks orders paid, then purchases grants, delivery emails, and in-app notifications run as idempotent retry-safe workflow steps.
- Added idempotent checkout: stable client idempotency keys (persisted per checkout intent) resolve retries to the original order and live Stripe session; Stripe session creation carries an `Idempotency-Key`.
- Added direct download links to buyer receipt emails: 72-hour HMAC-signed asset URLs (configurable TTL on the media signer) so buyers can grab files without logging in.
- Added creator rewards settlement engine: active premium subscriptions are allocated into `subscription_reward_allocations`, the pool is distributed across artists by qualified reward units into `creatorEarnings`, with first-earning and halfway-to-payout milestone emails (including a Stripe Connect reminder when payouts aren't ready).
- Added `PayoutRunWorkflow`: reserved earnings age past the 30-day window into payable, sellers above the $25 minimum receive Stripe transfers, failures email the artist and retry on the next run.
- Added artist weekly digest emails: plays, unique listeners, battles fought, and sales.
- Added complete in-place track management from the three-dot actions: metadata, release visibility and scheduling, access/download rules, sales settings, external links, cover art, master and optional audio files, credits, media retries, and lyrics/stem enrichment.
- Added orphaned-upload cleanup to the cron scheduler: uploaded R2 objects never registered as assets are deleted after a 7-day grace period, plus stale abandoned checkouts reconcile after 24 hours.

- Added fast-fail handling for media processing when the source master is missing from R2: master verification now uses a tight retry/timeout budget, terminal failures record a distinct `MASTER_OBJECT_MISSING` error code on the processing job instead of retrying a permanently missing object through Cloudflare's default exponential backoff.
- Added explicit deadlines to Media Processor Container RPC calls (inspect, loudness analysis, and render) so a container that fails to boot or a wedged FFmpeg job surfaces as a descriptive timeout error instead of hanging the workflow until the runtime cancels it.
- Added in-step terminal handling for permanently missing/stale masters in `MediaProcessingWorkflow` and `TrackEnrichmentWorkflow`: both workflows record the job failure and complete normally instead of throwing into engine-level retries, and enrichment never reaches paid StemSplit/transcription API calls without a verified master.
- Added a Credits section to the public track page below "More From This Artist" with grouped **Artists** (stage names, linked profiles), **Writers** (legal names, with split % when set), and **Producers** rows; featured artists now appear in the title byline ("with …") and in the player's artist display.
- Added artist credits and simple writer splits: `track_collaborators.credit_split_bps` migration, `artist`/`splitBps`/`alsoCreditAsWriter` support in collaborator inputs (a songwriter row is auto-created when a featured artist is also credited as a writer), an **Artist** role option with "also credit as writer" toggle and per-credit split inputs in the new track form.
- Added a Premium opt-out "Generate lyrics & stems" switch under Monetize Track in the new track distribution step; settlement only starts paid enrichment when enabled. The dashboard track lyrics tab button is now labeled "Generate lyrics with AI".
- Added media processing status badges (Ready / Processing… / Failed / Partially ready) to dashboard track cards using pipeline-aware `mediaStatus`.
- Moved the project form rights confirmation ("I own or control the rights…") from the distribution step into the Credits & Collaboration step, matching the track flow.
- Coupled purchase-gated downloads to monetization in the new track form: enabling "Require purchase" now turns on Monetize Track, and disabling Monetize clears the purchase requirement.

### Changed

- Changed Bio production to use the `soundkit.bio` custom domain while retaining `bio.mysoundkit.com` as a legacy alias; pull requests continue using `bio-pr-<number>.mysoundkit.com` previews.
- Changed pull-request web previews to use the canonical `soundkit-web-pr-<number>.mysoundkit.com` hostname across Alchemy and CI output.

### Fixed

- Fixed preview authentication origin mismatches caused by the web preview hostname changing from `web-pr-*` to `soundkit-web-pr-*`.
- Fixed browser smoke test flakiness by scoping test headers to API requests, mocking auth capabilities, and preserving real application error checks while allowing expected anonymous API responses.
- Fixed Bio media and live matching across nullable/legacy API shapes, guarded cross-origin auth handoffs by popup source, and exposed creator identity fields needed by public live detail pages.

- Fixed live stream shutdown so dashboard stops persist an ended experience without deleting reusable Cloudflare inputs, encoder disconnects take lifecycle precedence over stale input status, disconnected broadcasts leave public playback and discovery, and live genre labels render as `Hip-Hop` with Now Playing in the creator header.
- Fixed public OBS stream discovery by syncing Cloudflare Stream lifecycle state, recognizing reconnecting inputs, normalizing Stream playback hostnames and status payloads, and replacing technical setup copy with creator-facing guidance.
- Fixed live tips by creating Stripe destination charges on the platform account before transferring funds to the artist, and by returning a retryable provider error instead of an unhandled `500`.
- Fixed transactional email greetings to prefer platform usernames, fall back to first names, and avoid email local-parts.
- Fixed minimized and closed setup guides so they collapse back into the floating navigation and can be reopened from the setup-guide trigger.
- Fixed accepted collaboration messages that could remain stuck on a local “Sending proposal…” spinner, including legacy attachments whose proposal metadata is linked by workspace ID.
- Fixed Stripe v1 Connect account refresh so completed payout onboarding synchronizes to the payments page and artist setup guide, while preferring an already enabled seller account when duplicates exist.
- Fixed artist onboarding plan presentation so the Premium Artist price remains unobscured, optional profile and social links appear alongside streaming links in step 7, and required fields have clear red markers.
- Fixed project detail workspaces so existing uploaded masters can populate the ordered tracklist and existing concept/beat uploads can be added without re-uploading files.
- Fixed onboarding location lookup failures by preserving Google Places autocomplete when available and falling back to a normalized manual city, region, and country entry when Google rejects the configured key or is unavailable.
- Fixed chat collaborations so optimistic proposal cards reconcile after the server creates the workspace, dashboard project and track caches refresh after collaboration changes, and chat-created workspaces stay visible in the active organization while preserving legacy owner visibility.
- Fixed chat-created shared projects to default to EP metadata with a project genre, expose the genre and workspace track actions, and remove deleted project cards after a confirmed delete.
- Fixed sparse project PATCH requests so draft quick actions such as changing cover art do not default to public release mode or trigger release-readiness checks.
- Fixed PR previews against the shared pre-migration database: project and track reads no longer require versioning columns, project media reads use compatible projections, metadata detection fails closed to the legacy schema, and message polling remains healthy when collaboration tables are not installed yet.
- Fixed the battle waiting-room smoke fixture to match the production BattleBot lifecycle message after the replay status update.
- Fixed shared project uploads so only selected masters create ordered tracks and enter media processing/stem splitting; workspace assets remain unprocessed and private until used.
- Fixed parallel project and Battle Kit browser fixtures so project attachments stay isolated per client and live kit creation has the required released-track coverage.
- Fixed dashboard messaging to poll authoritative conversations and messages, preserve the active conversation across floating/full-page navigation, show actionable retry states, and reconcile optimistic sends and read state through one TanStack DB surface.
- Fixed TanStack DB auth-scope cleanup by waiting for live-query subscribers to detach before cleaning collections, preventing live queries from referencing manually cleaned notification sources.
- Fixed presence and live-room WebSocket clients to reconnect with bounded backoff, ignore stale socket callbacks, detect heartbeat timeouts, and avoid noisy premature closes during failed handshakes.
- Fixed public media and live detail routes to keep TanStack DB client-only while retaining server-loaded SEO metadata.
- Fixed notification mark-read, mark-all-read, and clear actions to update TanStack DB collections and unread counts immediately, revalidate authoritative server state on success or failure, and keep the notification menu synchronized during concurrent updates.
- Fixed battle chat presence to use the same Presence provider and freshness window as floating chat and Dashboard Messages, including periodic refreshes and local expiration of stale users.
- Fixed TanStack DB collection cleanup during auth-scope remounts so live queries stay attached to their active collection and optimistic comment writes remain visible after authentication resolves.
- Fixed concurrent community and video-comment browser smoke fixtures so Strict Mode remounts do not invalidate active live queries.
- Fixed community entry so opening a community confirms membership before granting access, free joins reconcile immediately, the member view uses the available page height, creator updates notify opted-in members, and community chat/posts stay fresh through TanStack DB polling and direct writes.
- Fixed browser smoke isolation for concurrent battle state, kept artist readiness toggles available after marking ready, and ensured interactive dashboard routes avoid pre-hydration actions.
- Fixed website mutation reconciliation so optimistic notifications, challenge requests, saved tracks, follows, playlists, communities, community messages, and conversation read state are read back from the server before completion; overlapping TanStack Query caches now invalidate together and failed settings/read mutations roll back cleanly.
- Fixed accepted battle invitations so the new scheduled battle is reconciled into Upcoming without a failed optimistic refetch, and normalized battle challenge usernames with or without `@`.
- Fixed project discovery cards and detail pages to match the frameless track presentation, restored project visibility for continent filters, and added published-project detail coverage.
- Fixed project and community discovery cards to use the shared frameless treatment while retaining useful community descriptions.
- Fixed public Live Creators and Live Parties filters so region, genre, and sort controls share the same four-column desktop row as Live Battles.
- Fixed battle waiting rooms to close and cancel automatically when both artists are not present and ready by the deadline, with read-only terminal results, persisted cancellation, and participant notifications.
- Fixed battle chat artist and BattleBot messages to use clean frameless bubbles, readable white semibold text, and resolved sender avatars.
- Fixed ended battle rooms to become read-only, stop stale BattleBot and lineup actions, close the associated live experience and queue, preserve completed/archived results in public discovery and dashboards, and redirect artists away from re-entering the artist room.
- Fixed battle camera and microphone setup to recover from stale device IDs, fall back to available browser devices, keep device selectors usable during recovery, and provide actionable permission errors.
- Fixed listening-party discovery to retain live rooms after their scheduled start, prevent public viewers from receiving host playback controls, validate party track changes server-side, and push playback updates to connected listeners over the room WebSocket.
- Fixed the video analytics dashboard to skip unsupported first-party requests for external videos, explain the limitation without an error state, and offer a retry action with the API error for hosted-video failures.
- Fixed track management by removing the broken full-page edit flow, preserving legacy edit URLs as redirects, allowing release dates and external links to be cleared or updated, and correctly clearing stale prices when monetization is disabled.
- Fixed live battle room reads against older preview databases by probing optional outcome and winner columns and selecting safe null fallbacks until the production schema rollout completes.
- Fixed live battle entry to distinguish assigned battlers from viewers, route artists to their control room, fall back safely from unauthorized artist URLs, and notify participants when their battle goes live.
- Fixed battle-room navigation and layout so pre-start artists can leave safely, active battles guard navigation for every participant, and chat stays independently scrollable within the viewport beside the scrolling battle content.
- Fixed Dashboard Join Battle routing to keep assigned artists in the authenticated room, public artist links to redirect into that room, fan queue mutations to update room state immediately, and round waiting-room chat to be discarded without losing the initial battle chat.
- Fixed live battle reconnects by resolving generated live experiences through their canonical battle IDs, restoring artist roles and RealtimeKit permissions after disconnects, allowing participating artists to bypass viewer gates, and keeping kit-based recovery available for empty legacy rooms.
- Fixed public battle entry for legacy live battles: missing rounds are rebuilt from both locked Battle Kits, stale Durable Object snapshots are repaired without discarding live phase state, and artist lineup selection remains available while an empty live room is repaired.
- Fixed battle kits and scheduled battle promotion: kit saves now refresh the current list, duplicate cover-asset joins are collapsed to one track, accepted requests leave Outgoing, public live routes show real upcoming battle cards with participant avatars and status, and Use Kit locks the selected lineup when entering the waiting room.
- Added shareable upcoming battle invites: signed-out fans retain the battle through signup and Premium checkout, automatically follow the referring artist, and receive replay-ready in-app and email notifications linked to the replay.
- Fixed battles that had no linked live experience by creating and persisting their RealtimeKit meeting on the first authenticated media join, while preserving the existing waiting-room Durable Object flow.
- Fixed the public Live Battles route to refresh real battle data and render Featured, Live Now, and Upcoming rails before populated genre rails.
- Fixed battle moderation ownership: BattleBot now controls timed stage transitions, active-artist microphone presets, and battle phase announcements in Arena Chat; manual artist promote/demote and remote mute controls are no longer exposed.
- Fixed battle challenge lifecycle handling: pending requests now expire after seven days, stale requests are reconciled by reads and the scheduled sweep, and senders can cancel pending outgoing requests from the dashboard. Battle requests now use optimistic TanStack DB state, while expired/declined/canceled requests and stale scheduled battles can be cleared safely.
- Removed duplicate payout/workspace prompts from the dashboard and payments page; payout setup now lives in the artist activation guide while Stripe account controls remain on Payments.
- Fixed Battle Kit creation affordances to require Artist Premium and four released, playable tracks before setup.
- Fixed dashboard payments initialization by gating Stripe Connect embedded components on a fully enabled payout account, preflighting account sessions, returning controlled Stripe failures, and indexing notification timestamps for TanStack DB lazy loading.
- Fixed community discovery and membership APIs in pull-request previews by detecting the deployed community schema and using legacy-safe reads until the additive community migration is applied during production deployment.
- Replaced the white placeholder avatar with a branded SoundKit SK fallback across website and server fallback data.
- Fixed Library account settings to read live Premium entitlements, route paid subscribers to billing management for upgrades/downgrades, and avoid treating admin-granted Premium access as unfinished checkout.
- Fixed public Explore hover and list accents to use muted gray/purple styling while preserving dashboard dropdown accents, and expanded the sidebar wordmark to fill its branded frame.
- Fixed transient inactive Durable Object connections on presence WebSocket upgrades by retrying the handoff and returning a retryable 503 instead of an uncaught 500.
- Fixed the creator live dashboard E2E mock so authenticated live-experience requests return an empty list instead of a 404 payload.
- Fixed payout, billing, sale, and Open Verse notification/email links that pointed to removed dashboard routes; all now land on the corresponding live dashboard destinations.
- Fixed eventually consistent interactive updates: notifications, video comments, messaging order, saved tracks, follows, and playlists now use scoped optimistic TanStack DB collections with rollback and canonical reconciliation; public artist and fan profiles now reflect follow state and follower counts immediately.
- Fixed missing R2 media references by clearing confirmed-deleted profile, track, and project asset keys after a 404, preferring current cover assets across dashboard/public surfaces, and making shared images recover when asynchronous source URLs change.
- Added focused track, project, and Open Verse detail actions for genre/status/visibility changes, clearer sell-track labeling, public-page navigation, and responsive action menus.
- Fixed minor AAC true-peak overshoots blocking streaming derivatives: normalization still attempts the strict -1 dBTP target, but verified encoded copies up to +0.5 dBTP are now accepted while the original master remains unchanged.
- Fixed track edit submission being blocked by the in-flight submission guard and stale status/genre validation; edit mode now preserves existing release metadata and allows draft status updates.
- Fixed Explore map React hydration failures by mounting the interactive geography map after client hydration.
- Removed the redundant Status dropdown from public Parties and Streams so Battles, Parties, and Streams each expose North America, Global, Genre, and Sort while rail-driven Live/Upcoming filtering remains URL-backed.
- Improved the Global Explore map’s flat overview sizing and centering for desktop and mobile layouts.
- Fixed Admin Genres reporting zero for persisted canonical genres by sharing persisted genre UUID resolution with discovery, and added indexes for genre-backed catalog filters.
- Fixed Arkansas profiles displaying an unknown country and disappearing from US/North America discovery by inferring United States from recognized US state names and abbreviations when country is blank.
- Fixed Explore rails stretching or bleeding the page, blank global “in” labels, contradictory Global-map callbacks, decorative continent filters, unsupported Live region links, and inconsistent Battles/Parties/Streams content spacing; global rails now read “On SoundKit” and rails snap-scroll internally.
- Fixed public profile images retaining destroyed preview URLs by deriving canonical media URLs from durable avatar/header object keys.
- Replaced multi-megabyte PNG sample covers with compact WebP assets and replaced the 805 KB avatar collage fallback with the existing 1.6 KB user placeholder.
- Fixed video comments silently failing: posting errors now surface a destructive toast with the API message, comment listings tolerate commenters without profile rows, and the video chat panel clears the fixed mobile bottom navigation so the comment input is reachable on small screens.
- Fixed legacy cover art failing to load on public track cards: the guarded media worker now serves cover art from both v2-pipeline rows (purpose "artwork") and legacy rows (assetKind "cover_art"), and the public track detail API returns canonical media-host URLs instead of stale upload-time hosts.
- Fixed track quick actions and released-track editing: main-file swaps now pass the required per-track upload metadata (previously rejected as "Invalid metadata."), cover-art swaps demote legacy NULL-purpose current rows so only one cover stays current, swapped-in masters relaunch the media processing workflow so derivatives regenerate, cover uploads send the real file MIME type, and the released-track editor picks its schema resolver at validation time so disabled Status/Genre fields no longer block saving.
- Fixed the explore home page stretching horizontally on large screens when card rails overflow; rails now scroll in place while the map keeps its full width.
- Fixed V3 True Peak correction attenuating the entire mix and pushing valid streaming derivatives below the accepted loudness range; pipeline V4 always guards AAC transient overshoot and adaptively lowers the limiter ceiling independently from loudness gain.
- Fixed media pipeline V2 consumer downloads returning a null loudness result after successful encoding, which caused four repeated renders and `Cannot read properties of null (reading 'integratedLufs')`; pipeline V3 now assigns and validates the measurement before registration.
- Raised preview media-container concurrency from 5 to 20, shortened idle sleep, preserved non-JSON Container diagnostics, and added processor stack logging so concurrent test uploads no longer surface opaque random 500s.
- Replaced vague upload/detail copy and “Variant Audio” cards with truthful upload/processing states and purpose-specific names, and blocked release actions in both UI and API until streaming media is playable.

- Replaced the browser-owned register/settle upload chain with one idempotent server finalization boundary that verifies R2 objects, records assets, saves release intent, and starts durable processing without waiting up to 15 minutes in the upload form.
- Fixed project track uploads using the project-asset namespace and detached callback timeouts; project audio now uses awaited Better Upload transfers through authenticated per-track source keys and the same atomic finalization path as individual tracks.
- Fixed premature publication and “track ready” emails: owners receive the ready notification only after playable streaming media is registered, while immediate and scheduled public releases are gated on media readiness.
- Fixed deterministic loudness failures repeatedly rendering the same derivative by preserving validation failures as Workflow step output, and disabled FFmpeg limiter auto-leveling.

- Fixed the artist profile page queueing every playable track when playing a single song; dashboard/private surfaces now always queue only the selected track.
- Fixed preview-environment media URLs pointing at a nonexistent `media-pr-<n>` host: local and PR preview stages now build asset URLs from the API origin's guarded `/media` route, while production keeps serving through the dedicated media domain.

- Added a centralized web notification dispatcher with deterministic in-app/email idempotency, preference policy, self-notification prevention, event metadata for future aggregation, and a delayed Cloudflare Queue for presence-aware missed-message email evaluation.
- Added real conversation read state and unread counts, notification-feed cursor pagination, mark-one-read support, follower live emails, video comment alerts, collaborator track-live alerts, and missing friend/collaboration/battle/Open Verse response emails.
- Comprehensively updated repository `README.md` with full technical architecture diagram, deep-dive breakdowns of all applications (`apps/server`, `apps/website`, `apps/native`, `apps/docs`) and shared packages (`@soundkit/*`), client-side MediaBunny audio engine details, Durable Object / Workflow background workers, local development guide, database operations, and quality verification gates.
- Added go-live CTA for queued battle viewers: queued users now receive an in-app notification and global toast when their battle opens, with a chooser dialog that navigates straight into the arena (auto-transition is used when watching a single queued battle from its own page).
- Raised battle admission capacity so thousands of fans can queue per live activity: the admission batch size is now configurable via the `BATTLE_ADMISSION_BATCH_SIZE` env var (default 1000) instead of a hardcoded 50.
- Added battle queue experience with persistent Postgres queue interest (`battleQueueEntries`), scheduled-phase waiting room, audio-visual battle stage countdown, batch admission between rounds, per-user queue/admission status in live room state, and Join Queue / Leave actions with navigation guard on the real battle route.
- Fixed non-voter removal boot so required-voter eligibility survives past voting close and batch admission does not run mid-round.
- Hardened Live around per-room Durable Object state, alarm-driven battle phases, authenticated role-scoped controls, synchronized party playback, Stream ingest lifecycle states, async live notification fanout, durable replay workflow scheduling, real-route premium enforcement, and shared preview/fullscreen UI contracts.
- Added battle lineup snapshot persistence, live experience lifecycle fields, compressed battle state-machine tests, and gated real live-route browser smoke coverage.

### Fixed

- Canonicalized R2-backed asset URLs against the active guarded media route so production catalogs never retain pull-request preview artwork links or omit the required `/media` path.
- Corrected the V5 AAC inter-sample peak retries so narrowly excessive True Peak encodes use available loudness headroom instead of repeatedly lowering an inactive limiter ceiling.
- Prevented pull-request previews from force-synchronizing branch-local Drizzle schemas against the shared production database, and separated preview Sentry environments from production alerts.
- Fixed autonomous battle timelines after tied rounds: completed scheduled rounds now enter sudden death or resolve the leading artist instead of advancing past the configured format, tied tiebreakers match persisted winner rules, and battle results now progress to the ended phase.
- Fixed explore search results rendering behind homepage map controls and replaced generic result icons with artist avatars, track covers, and project artwork.
- Added automatic thumbnails for linked YouTube videos and redesigned video, live-stream, and battle discovery cards around consistent horizontal 16:9 media layouts.
- Fixed mobile signup smoke navigation by using reliable document navigation for artist and fan credential links, with explicit route assertions for both paths.
- Fixed the notification badge/feed mismatch that could show unread activity while rendering an empty dropdown; unread totals now query all persisted notifications rather than only the first page.
- Resolved track upload race condition and conflicting state transitions in `NewTrackForm` and track settlement pipeline:
  - Made `@better-upload/client` and `@better-upload/server` the authoritative async upload layer using `uploadMasterAsync`, `uploadComponentsAsync`, and `uploadCoverAsync` with deterministic file matching instead of arbitrary index lookups.
  - Eliminated parallel upload progress simulation, wiring the upload modal and `FileUploadZone` directly to Better Upload's `masterProgresses` and real percentage state.
  - Centralized single-orchestrator completion in `handleSubmit`, removing premature track-level success toasts and navigation from upload callbacks.
  - Enforced backend R2 asset verification with `bucket.head` for authoritative object existence and size validation before asset recording.
  - Added user-scoped route namespace validation ensuring master audio keys conform to `tracks/${userId}/*` and cover keys conform to `uploads/${userId}/*`.
  - Hardened track settlement with typed `MASTER_UPLOAD_PENDING` response code and defensive recovery for transient upload latency.
- Stabilized Playwright E2E browser test suite (`pnpm run test:e2e`) across Chromium and Mobile Chrome runners:
  - Gracefully skipped preview smoke tests when remote API URL (`PLAYWRIGHT_API_URL` / `SOUNDKIT_E2E_API_URL`) is not configured.
  - Aligned live stream detail route assertions with the `LiveRoomAccessGuard` ("SoundKit Premium Required") overlay for unauthenticated visitors, while testing chat collapse/expand on public video detail routes (`/videos/video-1`).
  - Increased browser test timeouts to prevent parallel Vite compilation timeouts on discovery and live surfaces.
  - Stabilized Playwright `mobile-chrome` smoke tests on main application and signup surfaces by using responsive-safe locators and ensuring signup cards are scrolled into view before interaction.
  - Eliminated SSR React hydration mismatches in `TracksPage` by replacing direct render-time `localStorage` lookups with deterministic defaults.
  - Fixed TanStack Query undefined data warnings in `BattleQueueCta` by safely falling back to an empty array.

### Changed

- Unified ordinary and battle playback on one `-13 LUFS` streaming derivative, accepted from `-14` through `-12 LUFS` with True Peak at or below `-1 dBTP`; pipeline V2 also caches each source inside the processor container and removes redundant browser-generated WAV previews.
- Organized new source uploads under immutable per-user/per-track R2 keys (`tracks/{userId}/{trackId}/source/{assetId}-{filename}`).
- Changed download filenames to derive from the track title instead of the raw uploaded file: masters keep their source extension (`blunt-22.wav`), generated derivatives use `.m4a`/`.flac`, and cover art downloads as `blunt-22-cover.jpg`.
- Changed preview environments to share the single production `soundkit-media` R2 bucket instead of per-stage buckets, matching how stages share the application database: uploads from previews land in the same catalog storage, Destroy Preview removes the bucket binding from Alchemy state without deleting the bucket (`delete` is production-only), and bucket CORS uses a stable wildcard rule so stage deploys no longer rewrite each other's configuration.
- Relaxed derivative loudness verification tolerance from ±0.6 to ±1.0 LU (EBU/Apple-style delivery tolerance) so healthy two-pass loudnorm + AAC encodes are not rejected; True Peak must still be ≤ -1 dBTP.
- Clarified broad email notification preferences with new Messages and Live controls, and hid nonfunctional web push settings until a real push delivery channel exists.
- Updated repository `README.md` footer attribution to Rocktown Labs.
- Reworked `/dashboard/messages` into a mobile-app-style experience: on mobile the conversation list is the landing view, tapping a conversation opens that chat full-screen with a back button, and the list returns after back instead of forcing the first conversation open.
- Closing the floating chat bar by expanding into the full messages page now resets its state, so navigating back returns to the collapsed bar instead of an open chat.
- Reordered the dashboard mobile bottom nav to Home, Music, Create, Career, Live.

- Hardened realtime architecture with authenticated per-user presence Durable Objects, targeted presence reads, coalesced presence persistence, durable live-room chat rate limits, delta WebSocket chat events, Cloudflare observability metrics, and reactive message scrolling/TanStack DB collections.

- Reframed Friends & Collaborators as Network with distinct friends, followers, following, and requests views; separated fan and artist follower classification from music collaborators and workspace membership; replaced simulated workspace members, seat counts, and invites with persisted organization data and active-workspace authorization.

- Overhauled Artist Analytics (`/dashboard/career/analytics`) and Creator Payments (`/dashboard/career/payments`) to use 100% real, database-persisted telemetry and the existing Creator Rewards monetization architecture:
  - Retired all synthetic/manufactured analytics calculations (removed fake 72% qualified plays, fake 48h release curves, fake retention %, fake geographic distributions, fake loyalty segments, fake download multipliers, and arbitrary revenue per stream).
  - Implemented 30-Second Verified Play Rule (sessions with ≥ 30s playback, or ≥ 95% completion for tracks shorter than 30s) distinct from stricter Qualified Stream monetization events.
  - Built Listening Over Time real timeseries endpoints with metric toggle (Plays, Qualified Streams, Unique Listeners) across 7D, 28D, 90D, and 12M ranges with zero-filled inactive dates.
  - Added Track Performance table with per-track Plays, Qualified Streams, Unique Listeners, Qualification Rate, Avg Listen %, Completion Rate, and Estimated Rewards.
  - Added Audience & Loyalty analytics (New vs Returning Listeners, Returning Listener Rate, Catalog Depth, and Premium Supporters count).
  - Added Discovery Sources distribution across real playback source types and Live Impact analytics for Battles and Listening Parties.
  - Implemented privacy-safe Audience Geography (`MIN_LOCATION_LISTENERS = 3`) that buckets cohorts with < 3 listeners into "Other" and displays "Not enough location data yet" when total audience is insufficient.
  - Transformed Artist Payments page into a SoundKit Creator Earnings dashboard with real month-to-date estimated earnings, 30-day settlement reserve tracking, $25 minimum payout progress bar, monthly statements history, and embedded Stripe Connect payout rail.
- Fixed `masterUpload is not defined` runtime ReferenceError in `new-track-form.tsx` by correctly binding `selectedMasterFile` and uploaded track assets to `VisualWaveformSlotTrimmer`.
- Integrated client-side MediaBunny audio slicer (`apps/website/src/lib/media-bunny-slicer.ts`) to extract lightweight Hook & Open Verse slot snippet stubs (`.wav`) directly in the browser during track creation, uploading them as `open_verse_clip` assets to R2 and protecting full unreleased master tracks from leaks.
- Implemented Anti-Leech Guard (0-Uploads Rule) on Open Verse submissions (`/dashboard/open-verses/:genre/:id`), preventing empty accounts from submitting takes and guiding them to upload their first track or project.
- Added 3-part structured take submission uploaders (Mixed Audition Take, Raw Dry Vocal Take, and Stems/Project Archive) and direct Hook & Open Slot snippet downloader.
- Added canonical local and CI verification script `pnpm run verify` (`check-types`, `check:react-hooks`, unit/worker test suites, and production build) and aligned GitHub Actions CI pipeline.

- Fixed Dashboard career analytics computation (`/dashboard/career/analytics`) by querying both active workspace organization ID and personal user ownership (`tracks.organizationId` OR `tracks.ownerUserId`), and wiring `useAnalyticsOverviewQuery` so real stream counts, trends, and listener loyalty never show 0.
- Preserved exact user input casing on artist stage and display names across backend ranking endpoints and frontend leaderboard cards (e.g., "CG Stewart", "MF DOOM"), removing destructive title-case normalization.
- Fixed Artist leaderboard ordering: "Top Artists" ranks by overall momentum and total plays + follower count, "Rising Stars" ranks by live 7-day streams, and "New Artists" orders strictly by account join date (`authUser.createdAt DESC`).
- Formatted Recent Plays timestamps in `/library/recent` into clean, human-readable relative times ("Just now", "5m ago", "2h ago", "Yesterday", "Aug 18, 2026") replacing raw ISO timestamp strings.
- Upgraded Open Verse workflow (`/dashboard/open-verses` and `/dashboard/open-verses/:genre/:id`) with proper genre badge capitalization, audio take file picker & uploader dropzone, and stem auditioning.
- Added `VisualWaveformSlotTrimmer` component with interactive amplitude waveform bars, draggable hook start & open slot end trim markers, live playhead line, selection duration stats, zoom, and playback preview.
- Reordered Step 1 of New Track creation (`/dashboard/tracks/new`) so Cover Artwork is positioned at the top before metadata fields, and enforced cover art requirements for public releases with automatic SoundKit placeholder fallbacks for drafts and open verses.
- Updated Listening Party interactive preview (`/live/preview`) with fan-mode quick-save (`+` / Save to Library) controls on the synchronized player and tracklist rows while reserving replay actions for host perspective.
- Fixed track duration backfill scanner and duration resolution in `mapTrackSummary` to evaluate all audio asset kinds and fall back to existing audio durations on track cards.
- Cleaned up new track upload form (`/dashboard/tracks/new`) to keep dropzones clean and streamlined.

- Implemented "Auto-Play to Unlock" UX flow on track detail downloads: when a download is attempted on a track requiring first play, playback starts automatically in the music player accompanied by a guidance toast so fans can unlock and download files immediately.
- Added individual track saving (`+` / Save to Library) and stream actions across Project / Album tracklists (`/projects/:id`), enabling fans to bookmark specific album tracks to their library.
- Enhanced Listening Party fan controls (`/live/parties/:id`) by replacing host replay buttons with instant `+` / Save to Library buttons in both the synchronized player bar and tracklist.
- Upgraded Explore, Projects, Tracks, and Videos collection grids to a responsive 2-column base layout (`grid-cols-2` on mobile) eliminating single-column full-width stretching and excessive empty space on mobile browsers.
- Implemented smooth infinite scrolling across Artist leaderboards (`/artist/rising-stars`, `/artist/new`, `/artist/top`), Tracks (`/tracks`), Videos (`/videos`), and New Releases (`/new-releases`) using TanStack Infinite Queries and reusable `InfiniteScrollSentinel` with `IntersectionObserver`.
- Added dynamic 7-day live weekly play aggregation and sorting for rising artists on `GET /v1/artists` and `GET /v1/artists/:username`, with fallback to total play counts.
- Connected real stream playback counts into dashboard track listings and `/v1/analytics/overview` so creator dashboard analytics and career statistics accurately display all-time streams, retention, and listener loyalty.
- Enhanced public track and release ordering to prioritize releases published within a 30-day window while seamlessly falling back to catalog tracks.
- Integrated client-side `mediabunny` and `@mediabunny/aac-encoder` audio studio engine for instant in-browser audio metadata reading, waveform peak generation, and WebCodecs/WASM AAC preview optimization.
- Added browser-based `BrowserStudioRecorder` (Beta) component with live VU meter visualizer, device selector, real-time waveform inspection, and one-click take attachment to track uploads.
- Added dedicated unit tests in `track-settlement.test.ts` for non-complete public track visibility, soft-archiving deletion protection when purchases exist, and Whisper payload slicing.
- Implemented "Settle First, Enrich Later" pipeline for tracks and projects: newly uploaded public tracks are immediately discoverable and playable across Explore, Map, and Search without waiting for external AI workflows, and public query productionStatus restrictions have been removed.
- Made OpenAI Whisper lyric transcription resilient to large uncompressed WAV vocal files (> 25MB) by slicing audio payloads within Whisper size limits and isolating transcription errors so tracks always remain published, playable, and healthy.
- Preserved lifetime buyer library access when creators delete tracks by archiving/unpublishing rather than cascading deletion of purchased media assets.
- Optimized database query performance and eliminated Cloudflare Worker hanging on `GET /v1/messages/friends` (replacing unindexed dynamic CASE WHEN join with separate indexed lookups) and added query bounds to `GET /v1/battles`.
- Synced dual-channel alerts across billing, battles, payouts, and collaborations: added in-app notifications for failed subscription invoices (`/dashboard/billing`), in-app battle starting soon and results recap alerts (`/live/battles/:id`), Stripe Connect payout requirement alerts (`/dashboard/settings/payouts`), and companion transactional emails for accepted collaboration proposals.
- Fixed collaboration invites and notifications to ensure emails and in-app alerts are delivered exclusively to recipient collaborators and never to the creator/owner when adding credits, sending chat `/collab` proposals, or scheduling live events.
- Added full collaborator workspace access and editing permissions across track and project details (`GET`, `PATCH`, `assets`, `lyrics`) so invited collaborators can immediately view, edit, and contribute to shared workspaces.
- Fixed floating chat and messages page `/collab` command handling to automatically parse proposal titles, deliver email notifications to target chat participants, and notify the owner upon collaborator acceptance/rejection.
- Fixed floating chat and messages page `/share` command to preserve user's typed message alongside attached music and send both body text and track attachment seamlessly.
- Fixed direct message conversation deduplication and title resolution so multiple threads between the same users are merged into a single thread and displayed with the artist/friend's real name instead of "Untitled conversation".
- Implemented zero-RAM fast audio duration header parser supporting WAV (RIFF `fmt`/`data` chunks), MP3 (ID3v2 tags and Xing/VBRI/CBR frames), and FLAC (`STREAMINFO` block) in `< 1ms` via R2 byte-range requests (`bytes=0-131071`) to eliminate Cloudflare Worker 128MB OOM crashes during media uploads and duration backfills.
- Added admin track duration backfill fallback supporting background execution via `executionCtx.waitUntil(...)` when queue bindings are omitted.
- Fixed StemSplit track processing workflow by requesting vocals only (`outputType: "VOCALS"`), removing unnecessary stem storage, making stem asset database writes idempotent via `onConflictDoUpdate`, and automatically publishing tracks upon completion when marked for immediate release.
- Fixed interactive discovery map region syncing across homepage sections, tracks, videos, projects, and artist routes with bidirectional URL search parameter propagation and global/regional filter persistence.
- Fixed live chat `UserProfilePreviewModal` to query dynamic artist profile stats (real avatar, bio, follower count, track count) and styled role badges for high contrast.
- Fixed audio playback on shared music attachments by routing track payloads through `useAudioPlayer` context methods (`setCurrentTrack`, `setQueue`, `setIsPlaying`).
- Fixed sender perspective in floating chat collaboration proposal cards to correctly display Cancel / Open actions instead of Accept / Decline.
- Enabled invited and accepted collaborators to sequence project tracklists and update project metadata in `/v1/projects/:projectId`.
- Cleaned up draft project workspaces on collaboration decline and cancellation so unused drafts do not clutter the dashboard.
- Fixed floating chat music picker reference error by scoping uploaded/saved tracks queries and resolving valid playable track URLs.
- Fixed attachment schema validation failure when sending library tracks in messages by ensuring playback and download URLs are always populated.
- Fixed HTTP 500 / CORS error on `GET /v1/messages/friends` and conversations by safely serializing timestamps across all database date formats.
- Made draft collaboration workspaces real accessible projects in `/dashboard/projects` for both owners and invited collaborators with `POST /v1/projects/:projectId/tracks` file upload integration.
- Fixed project activity status entry text to prevent duplicate "draft Draft" labels.
- Remediated E2E test credential environment variable references in git history to comply with security secret scanning gates.

### Added

- Redesigned Listening Party stage with Apple Music-inspired layout: prominent album artwork on the left, synchronized audio player status header directly above the tracklist on the right, and full scrollable tracklist with quick Like, Save, and Buy actions.
- Added inline `/share` tabbed music library and platform explore picker directly above the chat composer in both `FloatingChatBar` and `MessagesPage`.
- Added inline `/collab` proposal creation popover allowing instantaneous collaboration invitations without dialog redirects.
- Upgraded Live Battle Arena preview with realistic 3-minute performance turns, switchover transitions, 2-minute audience voting windows, Kit vs Kit showcases, and artist next-track selection.

- Rebuilt floating chat widget into an Instagram-style direct messaging drawer: single unified search & inbox list, real-time presence indicators, click into conversation detail with back arrow, enlarge button to `/dashboard/messages`, and floating music player clearance.
- Added Collaboration Proposal Cards in chat with 24-hour expiration countdown, recipient Accept / Decline actions, proposer Cancel action, and workspace unlocking.
- Rebuilt Listening Party media stage into an integrated audio player centerpiece with Synced Lyrics & Tracklist tab switcher, fan save/purchase controls, host replay controls, and full-album purchase action.
- Upgraded Battle Arena with Best-of-3 round progression, lobby waiting state, fresh per-round fan vote resets, and celebratory match victory banner.
- Integrated real authenticated user profile resolution in chat `UserProfilePreviewModal` and applied default SoundKit branding banners across live stream and video fallback views.
- Added slash command support (`/collab [title]`, `/share`, `/help`) and file/music attachments across `FloatingChatBar` and `MessagesPage`, enabling instant creation of shared draft project workspaces with invite notifications and owner-only delete permissions.
- Added in-page `UserProfilePreviewModal` for previewing artist bio, followers, role, and follow actions directly from live battle contender cards and live stream chat without leaving the room.
- Restructured `/live/battles/$id` to position match metadata directly under the video, side-by-side 2-column voting buttons on mobile and desktop, and removed the single-artist creator panel.
- Reordered and expanded the homepage discover feed with 8 curated sections following the interactive map: Top Songs, New Releases, Live Battles, Top Artists, Featured Videos, Live Streams, Featured Projects, and Upcoming Listening Parties.
- Added safe bottom clearance (`max-lg:pb-24`) to `LiveChatPanel` message input bars to prevent obstruction by the fixed mobile bottom navigation bar (`ExploreMobileNav`).
- Added default sleek pitch-black header banner (`/soundkit-default-banner.svg`, 1500x500 standard dimension, 3:1 ratio) with centered SoundKit logo across profile shells and public artist pages.
- Added global `FloatingChatBar` provider for authenticated artists with dynamic clearance above the mobile audio player (`bottom-28 sm:bottom-6`), quick Friends/Chats tab switcher, and 1-click conversation starter.
- Added audio output device selector in `MusicPlayer` with real-time Bluetooth, headphones, and speaker enumeration (`navigator.mediaDevices.enumerateDevices` + `devicechange` events) and active output indicator.
- Added desktop accessibility tooltips across all music player controls (mini-player & full player).
- Added chat file and saved/purchased music attachments, attachment persistence, and one-click shared track/project workspaces with accepted collaborator permissions and notifications.
- Replaced Admin Ads prompt-only controls with real zero-budget house campaign creation, creative uploads/previews, and active/paused controls; repaired artist campaign payloads, media uploads, wallet display, real creative library, and uploaded-track promotion selection.
- Added onboarding and account-setting media layout preferences, with card/compact-list rendering across artist track, project, video, dashboard, and public profile collections.
- Added deduplicated in-app and transactional-email fan-out to pre-savers, artist followers, and profile followers when tracks, projects, and videos release or listening parties are scheduled.
- Simplified listening parties to scheduled, non-empty album/project or fan-playlist rooms; scheduled Premium artist projects now create release parties automatically, while Premium fan sources and artist video/chat presence remain explicit.
- Added public fan profiles, fan-to-fan follows, follower notifications, and account-aware My SoundKit profile/dashboard navigation.
- Added Premium-only battle opponent search by artist name/handle, native date/time challenge scheduling, acceptance-created public battle schedules, challenge status notifications, and profile challenge compatibility.
- Added Cloudflare Stream live-input status synchronization so OBS connection/disconnection drives public Live/Ended state and scheduled stream pages show the actual player only when broadcasting.
- Unified `/live`, battles, streams, and listening parties around real Featured, Live Now, Upcoming, filterable view-all, and genre collection rails; added live-experience genre persistence and removed dummy mobile live overview data.
- Added draft track/project quick-release actions and project track sequencing controls directly to dashboard detail pages.
- Added persistent Recently Played history to the web player, consumed completed queue entries, reliable single-track restart behavior, next-track metadata preloading, and a compact mobile player layout.
- Added Accounts v2 Stripe Connect onboarding for Premium artists, a Career Payments workspace with embedded payment and payout management, post-Premium routing, destination Checkout readiness checks, and artist payment setup prompts.
- Reworked admin Premium management around the two equal-price Fan and Artist Premium plans, including searchable multi-user grants, subscription visibility, welcome notifications and email, plus live Stripe promotion-code creation and redemption reporting.
- Added real Cloudflare Stream playback to public creator stream rooms, persisted live-input IDs, live status polling, and host-controlled input shutdown.

- Added automated Stripe product and recurring price creation upon catalog sync in Admin Payments (`POST /v1/admin/finance/payments/sync-plans`), auto-matching existing products/prices and provisioning sandbox catalog IDs in development mode.
- Added a RealtimeKit presets setup script (`packages/infra/realtimekit-presets.ts`) that creates or updates the eight SoundKit presets (battle lobby/artist/voter, party host/listener, stream host/viewer) via the Cloudflare API using Alchemy credentials, with `--dry-run` and `--delete` modes, strict app selection, and checked mutation responses.

### Added

- Redesigned creator stream and live hub cards to Twitch-style 16:9 poster cards with live pulse rings, viewer pills, source tags, genre badges, and streamer avatars.
- Connected live rooms and creator streams to real database snapshots (`liveExperiences`, `listeningParties`, `projectTracks`, and creator profiles) in `/v1/live/rooms/:roomId` and `/v1/live/experiences/:experienceId`, removing dummy fallback tracks and lyric mocks.
- Positioned Settings as strictly the final menu item in the "My SoundKit" explore sidebar navigation.
- Added Twitch-density 5–6 column responsive grids across live shelves and rails (`ExploreCollectionSection`, `ExploreCollectionGrid`, `BattleRail`).
- Redesigned Listening Party cards to high-fidelity album cover art posters with synchronized playback status, host badges, listener counters, and hover play triggers.
- Added artist "Active & Scheduled Streams" workspace in `/dashboard/live/streams` with real-time stream state, direct live room navigation, and typed `"CANCEL"` confirmation dialogs.
- Added typed `"CANCEL"` and `"FORFEIT"` confirmation modals across Dashboard Live Streams, Listening Parties (`/dashboard/live/parties`), and Battle matchups (`/dashboard/live`).
- Added sticky collapsible Twitch-style chat sidebar and creator panels (`LiveTwitchShell`, `LiveCreatorPanel`) across live streams, listening parties, live battles, and video detail pages (`/live/streams/$id`, `/live/parties/$id`, `/live/battles/$id`, `/videos/$id`).
- Added interactive Live Preview testing hub (`/live/preview`) with view switchers (Battle, Stream, Party, Video, Challenge), perspective toggles (Artist vs Fan), live chat testing, and stage simulators.
- Added automated in-app notification fanout to artist followers on stream creation and upon OBS encoder connection (`syncCloudflareStreamStatus`).
- Added sliding-window message rate limiting (max 5 messages per 5 seconds) in `LiveRoomDurableObject` chat room coordination.

### Fixed

- Filtered stale scheduled live streams (>3 hours past start time without active broadcast) from the public `/v1/live/experiences/public` endpoint.
- Fixed genre rail filtering across live hub, creator streams, and listening parties with normalized genre slug matching (`normalizeGenreValue`).
- Fluidly scaled live battle and listening party card widths to fit multi-column responsive breakpoints without container overflow.

### Fixed

- Fixed temporal dead zone `ReferenceError: Cannot access 'a' before initialization` in `apps/website/src/app/dashboard/admin.tsx` when accessing Payment Plans by declaring `monthlyCheckoutReady` prior to `checkoutReady`.

- Fixed global toast notifications across all admin and dashboard actions (including Premium user grants and Stripe catalog sync) by bridging `use-toast` callers directly into the active Sonner toast provider.
- Fixed `/dashboard/messages` Friends Online bar by defining `onlineFriends` and `isUserOnline` in `MessagesPage` and removing unused lucide imports.
- Fixed the `use-toast` adapters at `@/hooks/use-toast` and `@/components/ui/use-toast` to share a single ID generator and Sonner store, so notifications from either import path no longer replace or dismiss each other.
- Wired synced catalog Stripe IDs into the Better Auth checkout plan source, so checkout works from the catalog immediately after a catalog sync without deploying environment price IDs; deployed env price IDs still take precedence, and dev-sandbox `price_dev_*` placeholders never satisfy checkout.
- Fixed Stripe catalog sync so dev-sandbox `price_dev_*` placeholders never overwrite genuine Stripe IDs and are auto-discarded once a live `STRIPE_SECRET_KEY` is present, reused recurring prices must be USD, and the admin catalog reflects real checkout readiness (env-provided or synced catalog IDs).
- Fixed Stripe catalog sync results to report plans whose Stripe IDs were unchanged as `matched` (checked & up to date) instead of claiming every plan was newly created.

- Fixed floating artist chat bar by redesigning it as a compact circular docked trigger button at the bottom-right corner when closed, docking cleanly above the audio player when music is active to prevent obstruction of playback controls, and adding generous tab/chat button padding.
- Enhanced audio player device selector with Bluetooth/AirPods name permission unlocking (`getUserMedia` label resolution), AirPlay/HomePods network casting triggers (`webkitShowPlaybackTargetPicker` / `selectAudioOutput`), and added output device selection to the mobile player control bar.
- Fixed explore route navigation headers across Top Songs, Projects, Music Videos, New Releases, and Live Battles by removing redundant `< Back` buttons and standardizing on clean icon-and-title headers.
- Fixed floating artist chat bar to hide automatically when navigating to `/dashboard/messages`, and removed boilerplate `"Hey! Let's connect on SoundKit."` automated greeting when starting direct chats.
- Fixed Career Analytics Top Cities and Listener Loyalty Segments to show clean empty states when no catalog plays exist, dynamically calculating real loyalty distribution percentages and local city metrics once streams are tracked.
- Fixed database user search and friend relationship awareness in `/dashboard/messages` New Chat modal, enabling multi-participant group chats, relationship badges, and server-side profile search.
- Replaced mock dummy trend data in `/dashboard/career/analytics` with dynamic stream trends, source distributions, 48h release curves, and granular duration retention calculated from the user's real track plays and catalog.
- Overhauled the Admin Payments dashboard tab with a fully responsive layout: consolidated Payments Health and Stripe actions into a unified header card, replaced overflowing HTML tables in the Subscription Catalog with responsive plan cards, resolved overlapping price ID input labels, and added copy-to-clipboard helpers for environment variable keys.
- Fixed friend request acceptance and decline handling (`PATCH /v1/messages/friend-requests/:requestId`) to gracefully handle existing states, prevent 404s on pending requests, and ensure proper notification dispatch.
- Added URL-synchronized tabs (`?tab=all|collaborators|friends|requests|following`) to `/dashboard/collaborators` with separate views and counters for Track Collaborators, Mutual Artist Friends, Incoming/Sent Requests, and Followers.
- Fixed friends data parsing in `/dashboard/messages` New Chat modal and added active online presence bar with 1-click direct messaging from the collaborators workspace (`?friendId=...`).
- Kept unfunded artist ad campaigns out of serving, enabled global house-ad matching, stopped non-repeat queues at the final track, made failed release-email queueing retryable, used local party scheduling minimums, and rejected duplicate project reorder IDs.
- Fixed the listening-party dashboard SSR crash, refreshed live-surface E2E expectations, and restored admin user fixtures for static browser tests.
- Fixed Tracks Featured View All navigation so Back returns to the originating Tracks sections instead of a previously visited Projects route.
- Stopped restoring abandoned track/project creation attempts from local storage; confirmed navigation now discards temporary track records while explicit Draft publication remains private and editable.
- Fixed preview-deployment downloads for media stored in the canonical production bucket while preserving authenticated first-play and purchase access rules.
- Standardized newly created track download defaults across standalone and project-created tracks: authenticated users must play once before downloading, while free tracks are not purchase-gated.
- Fixed RealtimeKit preset provisioning by sending the complete required config, permissions, and UI payloads.
- Fixed webhook registration to auto-discover the SoundKit RealtimeKit app when the optional app ID variable is not configured.
- Added a manual GitHub Action for registering or removing the RealtimeKit webhook, and corrected webhook updates to use the RealtimeKit PATCH API.
- Added production and suffixed-preview queue routing for duration backfills, plus focused coverage for queue-name classification.
- Added track and project listening-access fields for the monetization model: free/public listening or Premium/purchased-only listening with optional exclusivity expiration.
- Added deterministic first-30-second WAV preview generation for track and project uploads, protected master URL gating, and VOD playback qualification sessions tied to source tracks.
- Added preview URLs to public track summaries so protected tracks remain previewable without exposing masters.
- Added a public SoundKit recording watermark asset and corrected RealtimeKit watermark configuration for bottom-right placement.
- Added a dedicated Cloudflare Stream API token binding and improved admin/Stripe/backfill diagnostics.
- Persisted live experiences (`live_experiences`) with RealtimeKit meeting ids, viewer/peak viewer tracking, recording and chat download links, plus a verified RealtimeKit webhook endpoint (`/v1/webhooks/realtimekit`) that marks meetings live/ended, publishes uploaded recordings as free public videos (battle replays included), and fans out go-live notifications to artist followers and premium watchers.
- Wired live experience creation and join flows to persisted meetings, gated listening party hosting behind a premium subscription (artists exempt), and upgraded BattleBot to a real round state machine with waiting-room admissions, non-voter boots, and winner resolution.
- Updated artist battle records (wins/losses) after a battle ends when peak concurrent viewers reach 10.
- Enhanced Project Creation with non-closing multi-select checkboxes for library tracks, aligned credits step with 1-click self-crediting, and fixed "Save Draft" button to store drafts with `status: "draft"` instead of publishing.
- Created public `/projects` explore route and public album detail route (`/projects/$id`) with album/EP/mixtape type chips, search, genre filtering, and full tracklist stream controls.
- Added Projects section under Songs on the home page (`/`) and added Projects link to public navigation sidebars.
- Unified Calendar and Release & Promo Kanban into `/dashboard/career/calendar` with 1-click "Battle Challenge" action buttons on Kanban cards.
- Filtered out current user (`me.user.id`) and unaccepted friend requests from `/dashboard/collaborators` and `/dashboard/team` lists, ensuring collaborators reflect credited track contributors.
- Updated `/v1/analytics/overview` endpoint to calculate real dynamic stream counts, followers, downloads, and revenue from database rows.
- Re-housed Ads manager to `/dashboard/ads` with Active Campaigns management & campaign detail inspector, 3-step Accordion Campaign Builder flow, direct file uploads with media player preview, macro region continent selection (All North America, All Europe, All Africa, Global), and Stripe-wired wallet top ups.
- Added Admin House Ad creation (zero budget required) and campaign run status toggling in `/dashboard/admin`.
- Added Recharts interactive stream area chart, discovery sources stacked area chart, geographic reach horizontal bar chart, and listener loyalty breakdown (Super Listeners vs Casual vs Lapsed) to `/dashboard/career/analytics`.
- Added workspace rename endpoint (`PATCH /v1/me/workspace`) and upgraded `/dashboard/team` with workspace name editing, 5 subscription plan seats management, and separation of track collaborators.
- Fixed Account settings email input password manager autofill with readOnly & autoComplete off attributes, added URL search param tab syncing (`?tab=profile|account|notifications|privacy`), and persisted profile photo/header image previews with instant query invalidation.
- Added persistent track saving endpoint (`POST /v1/library/saved/:trackId`) and interactive heart save controls in `TrackCard` and track detail views.
- Added full playlist management backend (`POST /v1/library/playlists`, `POST /v1/library/playlists/:id/tracks`) and updated `/library/playlists/$id` with tabs for DB search, Saved Tracks, Recently Played, and Recently Watched.
- Redesigned `/shop` page with `forSale` purchasability filtering, clean genre pill filters, Grid/List view mode toggle, and 20-item pagination.
- Fixed play count calculations on artist profiles to calculate the true sum of all track plays.
- Removed outdated location filter text from public `/tracks` header.
- Added transactional email templates suite (battle challenge, reminder, results, billing issue, collaborator invite, verification, friend requests, followers, open verse, org invite, password reset, receipts, sale notifications, welcome emails) and an asynchronous email delivery outbox service with retry/event tracking (`email_delivery_outbox` table).
- Added artist friend requests system with collaborator management endpoints and dashboard workspace.
- Expanded AI Studio with prompt assistant, stem generator, AI voice models, master track enhancement, and credit usage tracking.
- Added purchase detail view (`/library/purchased/$purchaseId`) for audio license downloads and item details.
- Added Resend-backed track lifecycle emails with React Email templates, a local transactional email preview package, notification preference controls, and a verified Resend webhook endpoint.
- Added a dashboard lyrics workspace for artist-entered sectioned lyrics, draft sync points, manual timestamp editing, pending revision saves, and synced lyrics approval.
- Added OpenAI timestamped vocal transcription after StemSplit processing, storing word-derived timed lyric lines for track playback and live overlays.
- Added persistent AI credit grants and real admin finance actions for Stripe coupon syncing, premium grants, and credit grants.
- Added React hook import smoke protection to CI to catch missing hook imports before browser smoke tests crash.
- Added POST /v1/admin/finance/payments/grant-premium endpoint enabling admins to grant active premium subscription rows to users.
- Added "Grant Premium Access" action and real coupon view to the admin finance dashboard UI.
- Added Open Verse Submissions Review Desk to `/dashboard/open-verses/$genre/$id`, enabling creators to audition contender vocal takes and accept them directly into official track credits and splits.
- Added Open Verse toggle sync (`isOpenVerse`) to `PATCH /v1/tracks/:trackId` for enabling or closing open verse listings on existing tracks post-creation.
- Added secret unlisted link sharing mechanism for private tracks so non-members can stream full-quality audio via direct link without logging in or appearing in public explore feeds.
- Added global Keyboard Shortcuts System (`KeyboardShortcutsProvider`) featuring `Cmd+K` command search palette, `?` shortcuts cheat sheet, and input-protected media hotkeys (`Space`, `M`, `Shift+Left`, `Shift+Right`).
- Added Mini Player floating pill widget and interactive reorderable/clearable queue drawer with persistent local storage.
- Added pre-commit `lefthook.yml` quality gates (`oxfmt`, `oxlint`, `check-types`) and gated `package.json` build script.
- Added `GlobalErrorFallback` component to root TanStack router configuration to gracefully capture unexpected client exceptions.
- Added deferred upload support for projects and tracks, delaying R2 bucket asset uploads until form submission.
- Added an "Open Verse" configuration switch to the track wizard, enabling inline publishing of open verse slots on submission.
- Added real-time creator battle statistics to the dashboard live metrics, replacing placeholder mock stats.
- Added a detailed track battle history page displaying matchup vote counts, viewer stats, and round results.
- Integrated Cloudflare Stream live broadcasts in the dashboard, enabling stream initialization, RTMPS/SRT configuration panels, and live video previews.
- Added admin Stripe subscription catalog controls for viewing payment health, syncing missing Stripe products and prices, and importing existing Stripe price IDs.
- Added playback qualification foundations for 70% Premium stream rewards, annual Premium pricing defaults, artist-only uploads, and pending-review ad campaign defaults.
- Added demo WAV playback fixtures and persistent media player routing so track preview flows can be reviewed before live uploads are tested.
- Added project agent workflow guidance covering skill discovery, GitHub issue tracking, PR flow, quality gates, and changelog expectations.
- Added local draft persistence and an unsaved-changes navigation guard to the track and project creation wizards, blocking accidental exits while forms are dirty and restoring drafts on return.
- Added a `db:seed:demo` script that seeds the demo WAV fixtures as public, playable tracks owned by a chosen artist profile for playback and stream qualification testing.
- Added a "Back to App Home" link and home-bound brand link to the dashboard sidebar for escaping the dashboard route.
- Added a "Reset Draft" button to the track and project creation wizards when a draft is restored from `localStorage`.
- Added Release Schedule controls (Immediate vs Scheduled Release Date) to the track creation wizard, displaying expected release dates on the track completion screen.
- Added an Upload & Processing progress overlay modal during track submission, ensuring real asset registration and automatic navigation to the track details page with instant playback.
- Added real user notifications engine with `userNotifications` and `trackPreSaves` database tables, OpenAPI routes (`GET /v1/notifications`, `POST /v1/notifications/read-all`, `POST /v1/tracks/:id/pre-save`), and live header bell dropdown.
- Added track confirmation page share link copy functionality and AI time-synced lyrics transcription & battle transcript generator.
- Added mobile-responsive compact track page layout with direct "Buy Now" checkout and "Add to Cart" actions.
- Added URL search parameter synchronization across all Explore list routes (`/tracks`, `/artist`, `/videos`, `/shop`, `/live/battles`, `/live/parties`, `/live/streams`), preserving region, genre, and sort filters across page reloads and link sharing.
- Added live debounced search to `ExploreHeader` with categorized dropdown results for Artists, Songs, Projects, and Battles.
- Added 1-Hour daily guest playback meter for unauthenticated listeners, pausing playback and displaying a sign-up modal when the free daily limit is reached.
- Added automatic login redirects for unauthenticated users navigating to "My SoundKit" library routes while preserving free browsing of all explore routes.
- Added an admin-controlled Explore default setting so `/` can start the existing map home with app-wide totals by default, with Arkansas/local discovery still available as the fallback mode.
- Added a Live Studio setup flow for battles, parties, and streams with stream details, audience feature toggles, encoder credentials, chat preview, and stream health panels.
- Added app-wide genre rails across tracks, videos, artists, shop, and live discovery routes so every supported genre has a horizontal section and filtered view-all link.
- Added dynamic Better Auth base URL and Cloudflare preview origin allowlists so PR previews and worker subdomains can authenticate against the API.
- Added separate RealtimeKit-oriented live dashboards and room scaffolds for battles, listening parties, and streams, including BattleBot lobby/voting rules, party playlist/lyrics cues, stream analytics panels, and artist-only profile challenge actions.
- Added authenticated live experience APIs for RealtimeKit meeting creation, participant preset tokens, BattleBot voter snapshots, notification fanout payloads, and single-session conflict checks.
- Added region-slug canonical URLs for track and video detail pages (`/tracks/$regionSlug/$slug`, `/videos/$regionSlug/$slug`), with id-or-slug server resolution and legacy `/$id` routes retained as wrappers.
- Added a video comments system with a `video_comments` database table, authenticated `GET/POST /v1/videos/:videoId/comments` endpoints, and a comments section on the video detail page.
- Added genre and visibility controls to the video upload form and a unique `videos.slug` column for canonical video URLs.
- Added a queue drawer with reorder, clear, and remove controls, a native share sheet with clipboard fallback on track pages, and ready-cover-first download actions in the track download manager.

### Changed

- Reworked the public home and live discovery surfaces to use real API-backed tracks, projects, videos, artists, battles, and listening parties with empty states instead of placeholder cards.
- Replaced the artist floating chat mock with real API-backed conversations and messages, restricted the widget to artist accounts, and added fan-accessible sign-out from Account Settings.
- Made battle challenge issuance persist challenge records and notify the challenged artist, with consistent Premium Artist gating across challenge entry points.
- Reworked the dashboard video upload flow to use resumable UpChunk chunked uploads to Mux, client-side file validation, live progress bars, and real project/track linkage instead of mock history.
- Redesigned the admin payments tab around payment health, a compact subscription catalog, clearer Stripe actions, and improved coupons/grants management.
- Updated RealtimeKit REST client response handling to match Cloudflare's standard payload shape (`data`) and documented meeting fields.
- Removed fake working rooms, demo catalog fallback audio, and placeholder Stripe prices/coupons across RealtimeKit, tracks, admin finance, and billing APIs.
- Formatted repository codebase with oxfmt.
- Updated all track and video list links across explore, shop, and dashboard surfaces to use canonical region-slug URLs when available, falling back to legacy id routes.
- Converted track and video detail pages from route components into shared prop-driven `TrackDetailPage`/`VideoDetailPage` components reused by both canonical and legacy routes.
- Reworked the missing track duration backfill into an asynchronous queue job (`track-duration-backfill` + DLQ) with per-asset `workflow_jobs` rows, retries, and a live admin status endpoint (`GET /v1/admin/tracks/backfill-durations/status`) that the dashboard polls until the background run completes.
- Added a `soundkit-recordings` R2 bucket with a scoped upload token and wired `RECORDINGS_*` bindings onto the server for live recording storage.
- Delayed live-experience recording publication so uploaded RealtimeKit recordings become public videos one hour after upload: the webhook schedules a `live_recording_publish` `workflow_jobs` row, a cron sweep copies the file into the persistent public media bucket, and only then creates the video (battle replays included), retrying failed copies.
- Added client-side cover image recompression (`optimizeCoverImageFile`) that downscales and re-encodes track cover art to JPEG/WebP below ~1MB before upload, so stored covers and social previews are fast and lightweight.
- Enriched track social share metadata with music-specific Open Graph/Twitter tags: `og:image:secure_url`, `music:duration`, `music:musician`, `og:audio`, `og:locale`, `twitter:site`, and `twitter:image:alt`, plus a track duration in JSON-LD `MusicRecording` and a richer social description.

### Fixed

- Fixed the mobile music player spacing so expanded and minimized playback controls give the current track title and artist more room, and expanded mobile public/dashboard navigation coverage.
- Fixed live experience creation (`POST /v1/live/experiences`) returning `503` on preview workers by binding `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_REALTIMEKIT_APP_ID` to the server Worker, enabling mock RealtimeKit fallback on preview stages, and falling back to a mock Stream live input for OBS streams when Cloudflare Stream is unavailable.
- Improved public item share metadata for tracks, projects, and videos so social cards use the real title, creator, cover artwork, canonical URL, and structured data.
- Fixed track save hearts with optimistic visual feedback, toast confirmation, and click-locking while saves are in flight, and simplified saved-library dates.
- Fixed the project creation release plan with explicit listed/unlisted visibility, calendar scheduling at midnight, and clearer submit validation feedback.
- Fixed project creation track selection spacing, track-style collaborator invites, and project collaborator persistence.
- Fixed the new project page crash when restoring a saved draft by stabilizing project form defaults, reusing artwork preview object URLs safely, and disabling placeholder PostHog initialization that spammed `/ingest` 404s without capturing useful diagnostics.
- Fixed the `/dashboard/videos/new` infinite-loop crash (React error #185) caused by the new-video draft guard restoring an inline `defaultValues` object identity into `form.reset()` on every render; the guard now restores from a stable ref.
- Fixed social share card quality for tracks by generating Facebook/Google-friendly descriptions (80–150 chars), emitting image dimension hints only for the known 1200×630 fallback card, and compressing uploaded cover art so `og:image` is no longer a multi-megabyte square file.
- Fixed audio settlement follow-up behavior so free artists publish once audio and cover art settle, premium artists continue into StemSplit/transcription, artists receive in-app live/processing notifications, and admins can backfill missing track durations.
- Fixed audio upload publication so tracks and project tracks are first saved as private intake records, get master/cover assets attached with Media Bunny duration metadata, then settle into the processing workflow before becoming live.
- Fixed new track pages crashing when restored drafts omitted `status`, and made track/project artwork selectors consistently square, centered, and image-first.
- Fixed new track submissions retaining stale local draft/media metadata and failing to attach uploaded cover artwork to the persisted track asset record.
- Fixed cover artwork upload cards rendering as wide clipped previews by using a square image-first layout with visible artwork controls.
- Fixed browser multipart uploads crashing on R2's part-upload response (`TypeError: null is not an object (evaluating 'getResponseHeader("ETag").replace')`) by exposing the `ETag` response header through the media bucket CORS rule so `@better-upload` can read it when building the complete-multipart request.
- Fixed uploads failing before R2 storage by validating JSON request bodies against a cloned stream so the original body remains readable by the signed-URL upload handler instead of returning `400 Invalid JSON body`.
- Fixed Mux webhook retries dead-locking by only short-circuiting already-processed or ignored events and marking failed event rows so Mux's retry queue resumes, and by persisting a derived thumbnail URL when `video.asset.ready` fires.
- Added a `DELETE /v1/videos/:videoId` endpoint with ownership checks and Mux asset/upload cleanup, plus a dashboard delete confirmation dialog wired to it.
- Fixed the genre selector collapsing to a single option by merging persisted genre rows with the full fallback catalog so the dropdown always shows every supported genre.
- Fixed track and project wizard uploads hanging for up to two minutes when a file upload to object storage fails by wiring `onUploadFail` handlers that surface the error and resume submission immediately.
- Added signed-URL upload trace logging (`upload_signed_url_requested`/`_issued`/`_rejected`) so Cloudflare invocation logs show upload request outcomes per route.
- Fixed track and project creation so server drafts are created before large R2 uploads, staged files upload on Complete, saved drafts appear in dashboard lists, and failed uploads leave recoverable draft records.
- Fixed track and project delete actions with title-confirmation dialogs, visible deleting state, and list revalidation.
- Fixed track and project upload persistence so submitted cover art and audio/project assets create durable asset rows instead of disappearing after form submission.
- Fixed the dashboard track transcription button so it queues the real processing workflow instead of rendering fake lyrics.
- Fixed route string drift in the dashboard live track stats route.
- Fixed Sentry issue `SOUNDKIT-WEB-A` (`ReferenceError: Can't find variable: toast`) on track detail page.
- Fixed missing `challengeSearch` and `challengeSchedule` state declarations in `LivePreviewShowcase`.
- Fixed cart provider allowing multiple duplicate digital download purchases of tracks and projects.
- Fixed the Explore tracks filter JSX so the region type handler is declared once.
- Fixed the Explore videos route crash caused by stale filter setter references after URL search parameter syncing.
- Replaced the expanded and collapsed Explore sidebar brand images with styled text marks.
- Fixed public `/v1/tracks` filtering so only `ready` tracks populate the main public songs feed, while `open_verse` tracks route to the Open Verses hub and `draft` tracks remain private in creator dashboards.
- Fixed artist stage name and genre capitalization across leaderboards and profile headers.
- Fixed dummy `#12` rank display on artist profiles with no tracks or stats, showing a clean "Unranked" state.
- Fixed the new track form crashing on the Distribution step with `Can't find variable: FormDescription` due to a missing import.
- Fixed preview deployments failing on Cloudflare's 25 MB per-asset upload limit by excluding the local demo WAV fixtures from uploaded assets via `.assetsignore`.

- Fixed file picker dialog double-triggering by stopping click propagation inside the file dropzone container.
- Standardized genre options by converting input text boxes into Select dropdowns supporting all standard genres across dashboard wizards (projects, tracks, and videos).
- Fixed battles router precedence bug where wildcard `/{battleId}` route captured requests intended for `/stats` route.
- Fixed missing authentication checks on Cloudflare Stream live broadcast routes and verified authentication boundaries via integration tests.
- Fixed the music player route matching for region-slug track URLs so playback highlights and queue sync still resolve under the new canonical URLs.
- Fixed track drafts restored in edit mode overwriting save values by adding persist/restore-on-mount options to the form draft guard.
- Fixed duplicate tracks entering the playback queue by deduping queue additions by track id.
- Fixed track downloads attaching the wrong asset by exposing ready covers first in the track asset mapping and cleaning up prior `cover_art`/`master` assets on re-upload.
