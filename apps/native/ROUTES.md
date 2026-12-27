# Native route architecture

`lib/route-manifest.ts` is the canonical web-to-native route map. Run
`bun run check-routes` from this package whenever tab ownership or route support
changes.

## Native navigation ownership

| Tab       | Expo route   | Stack responsibility                                               |
| --------- | ------------ | ------------------------------------------------------------------ |
| Explore   | `/`          | Public tracks, projects, videos, artists, communities, and shop    |
| Library   | `/library`   | Saved/recent content, playlists, purchases, and listener settings  |
| Live      | `/live`      | Battles, listening parties, and creator streams                    |
| Dashboard | `/dashboard` | Creator catalog, community, messages, live tools, and career tools |

The four product tabs are generated from `NATIVE_TAB_ROUTES`. Each tab owns a
native stack, so its menu destinations keep the tab bar visible while opening a
placeholder route. Authentication remains in the Account drawer destination.

## Placeholder routes

The navigation shell currently exposes the same destination menus as the web
mobile navigation:

- Explore: Songs, Projects, Videos, Genres, Artists, Shop, and Communities
- Library: Recently Played, Recently Watched, Playlists, Saved Tracks,
  Purchased, and Account
- Live: Battles, Listening Parties, and Streams
- Dashboard: My Music, My Career, Live, and Create New

These routes intentionally show a branded “Route ready” placeholder until their
feature surfaces are implemented natively. The placeholder status means the
navigation contract is real; it does not imply that the underlying feature is
complete.

## Intentional differences

- Admin, pricing/checkout marketing, and project editing remain web-only.
- Track uploads are native: `/dashboard/music/tracks/new` (and the legacy
  `/dashboard/tracks/new`) run the New Track flow through the shared
  `POST /v1/uploads/*` Better Upload routes and `POST /v1/tracks` /
  `POST /v1/tracks/{trackId}/finalize-upload`. Uploads use the same session
  transport; they are an explicit transport exception in `lib/track-upload.ts`.
  Other high-bandwidth creator uploads (video editors) remain web-only.
- Projects are native: `/dashboard/music/projects/new` (and the legacy
  `/dashboard/projects/new`) run the New Project flow. It mirrors web's four
  collapsible steps (Project Details, Tracklist, Release Plan, Credits & Rights)
  with the shared `StepAccordion` and `CreditsEditor`, creates the project via
  `POST /v1/projects/`, uploads cover art through `POST /v1/uploads/media`, and
  uploads each new track through `POST /v1/uploads/track-source` followed by
  `POST /v1/tracks/{trackId}/finalize-upload` before settling the project with
  `PATCH /v1/projects/{projectId}`. When a listed project's tracks are still
  processing, artwork and metadata are saved without the release request so the
  project publishes automatically once every track is playable.
- Responsive mobile web navigation is not the Expo tab bar. It continues to use
  TanStack Router and the web navigation components.
- Explore is the native default tab, whereas authenticated web creators may land
  on `/dashboard`.

## API contract

`lib/soundkit-api.ts` instantiates `hc<AppType>` from the server's canonical Hono
RPC contract. Normal JSON API access must use this client. Binary uploads,
streaming media, webhook callbacks, and WebSockets remain explicit transport
exceptions, matching `apps/server/src/rpc-contract-policy.ts`.
