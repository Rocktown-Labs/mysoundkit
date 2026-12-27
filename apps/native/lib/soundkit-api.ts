/* eslint-disable one-var, sort-vars */
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { hc } from "hono/client";
import type {
  ClientResponse,
  InferRequestType,
  InferResponseType,
} from "hono/client";

import type { AppType } from "../../server/src/rpc-contract";
import { API_BASE_URL } from "./api";
import { authenticatedFetch } from "./authenticated-fetch";

export const apiClient = hc<AppType>(API_BASE_URL, {
  // The Expo auth client persists the session in SecureStore rather than the
  // native cookie jar, so plain `credentials: "include"` requests stay
  // unauthenticated. authenticatedFetch attaches the session cookie header.
  fetch: authenticatedFetch,
  init: { credentials: "include" },
});

export class NativeApiError extends Error {
  public status: number;

  public constructor(message: string, status: number) {
    super(message);
    this.name = "NativeApiError";
    this.status = status;
  }
}

async function rpcJson<T>(
  response: ClientResponse<T, number, "json">
): Promise<T>;
async function rpcJson(
  response: Pick<Response, "json" | "ok" | "status">
): Promise<unknown>;
async function rpcJson<T>(
  response: Pick<Response, "json" | "ok" | "status">
): Promise<T> {
  if (response.ok) {
    return response.json() as Promise<T>;
  }
  const errorPayload = (await response.json().catch(() => null)) as {
      message?: string;
    } | null,
    message =
      errorPayload?.message ??
      `SoundKit API request failed: ${response.status}`;
  throw new NativeApiError(message, response.status);
}

// ---------------------------------------------------------------------------
// Endpoint handles (bound once so the RPC client infers request/response types)
// ---------------------------------------------------------------------------

const artistGet = apiClient.v1.artists[":username"].$get,
  artistMediaGet = apiClient.v1.artists[":username"].media.$get,
  artistsGet = apiClient.v1.artists.index.$get,
  battleGet = apiClient.v1.battles[":battleId"].$get,
  battlesGet = apiClient.v1.battles.index.$get,
  billingCheckoutPost = apiClient.v1.billing.checkout.$post,
  billingPortalPost = apiClient.v1.billing.portal.$post,
  genresGet = apiClient.v1.discover.genres.$get,
  listeningPartiesGet = apiClient.v1["listening-parties"].index.$get,
  liveExperienceGet = apiClient.v1.live.experiences[":experienceId"].$get,
  liveExperiencesGet = apiClient.v1.live.experiences.public.$get,
  meEntitlementsGet = apiClient.v1.me.entitlements.$get,
  meGet = apiClient.v1.me.index.$get,
  meNotificationSettingsGet = apiClient.v1.me["notification-settings"].$get,
  meNotificationSettingsPatch = apiClient.v1.me["notification-settings"].$patch,
  meProfilePatch = apiClient.v1.me.profile.$patch,
  networkGet = apiClient.v1.network.index.$get,
  openVersesGet = apiClient.v1["open-verses"].index.$get,
  peopleSearchGet = apiClient.v1.messages.people.$get,
  projectCreatePost = apiClient.v1.projects.index.$post,
  projectGet = apiClient.v1.projects[":projectId"].$get,
  projectPatch = apiClient.v1.projects[":projectId"].$patch,
  projectsGet = apiClient.v1.projects.index.$get,
  publicProjectGet = apiClient.v1.projects.public[":projectId"].$get,
  publicProjectsGet = apiClient.v1.projects.public.$get,
  sellerStatusGet = apiClient.v1.seller.status.$get,
  trackCreatePost = apiClient.v1.tracks.index.$post,
  trackFinalizeUploadPost =
    apiClient.v1.tracks[":trackId"]["finalize-upload"].$post,
  trackGet = apiClient.v1.tracks[":trackId"].$get,
  tracksGet = apiClient.v1.tracks.index.$get,
  videoCreatePost = apiClient.v1.videos.index.$post,
  videoDirectUploadPost = apiClient.v1.videos["direct-upload"].$post,
  videoGet = apiClient.v1.videos[":videoId"].$get,
  videoCommentsGet = apiClient.v1.videos[":videoId"].comments.$get,
  videosGet = apiClient.v1.videos.index.$get,
  libraryOverviewGet = apiClient.v1.library.overview.$get,
  libraryPlaylistDelete = apiClient.v1.library.playlists[":id"].$delete,
  libraryPlaylistGet = apiClient.v1.library.playlists[":id"].$get,
  libraryPlaylistsGet = apiClient.v1.library.playlists.$get,
  libraryPlaylistsPost = apiClient.v1.library.playlists.$post,
  libraryPlaylistTrackDelete =
    apiClient.v1.library.playlists[":id"].tracks[":trackId"].$delete,
  libraryPlaylistTracksPost =
    apiClient.v1.library.playlists[":id"].tracks.$post,
  libraryPurchaseGet = apiClient.v1.library.purchases[":purchaseId"].$get,
  libraryPurchasesGet = apiClient.v1.library.purchases.$get,
  libraryRecentGet = apiClient.v1.library.recent.$get,
  librarySavedGet = apiClient.v1.library.saved.$get,
  librarySaveTrackDelete = apiClient.v1.library.saved[":trackId"].$delete,
  librarySaveTrackPost = apiClient.v1.library.saved[":trackId"].$post,
  libraryWatchedGet = apiClient.v1.library.watched.$get,
  communitiesGet = apiClient.v1.communities.index.$get,
  battleKitsGet = apiClient.v1.battles.kits.$get,
  battleRecordGet = apiClient.v1.battles.record.$get,
  battleStatsGet = apiClient.v1.battles.stats.$get,
  liveMyExperiencesGet = apiClient.v1.live.experiences.me.$get,
  analyticsOverviewGet = apiClient.v1.analytics.overview.$get,
  analyticsTimeseriesGet = apiClient.v1.analytics.timeseries.$get,
  analyticsTracksGet = apiClient.v1.analytics.tracks.$get,
  analyticsAudienceGet = apiClient.v1.analytics.audience.$get,
  analyticsEarningsGet = apiClient.v1.analytics.earnings.$get,
  merchPhysicalReleasesGet = apiClient.v1.merch["physical-releases"].$get,
  merchDesignsGet = apiClient.v1.merch.designs.$get,
  publicMerchGet = apiClient.v1.merch.public.$get,
  publicMerchDesignGet = apiClient.v1.merch.public[":designId"].$get,
  publicPhysicalReleasesGet =
    apiClient.v1.merch.public["physical-releases"].$get,
  publicPhysicalReleaseGet =
    apiClient.v1.merch.public["physical-releases"][":releaseId"].$get,
  conversationsGet = apiClient.v1.messages.conversations.$get,
  conversationMessagesGet =
    apiClient.v1.messages.conversations[":conversationId"].messages.$get,
  conversationMessagesPost =
    apiClient.v1.messages.conversations[":conversationId"].messages.$post,
  conversationReadPost =
    apiClient.v1.messages.conversations[":conversationId"].read.$post,
  friendsGet = apiClient.v1.messages.friends.$get,
  // Creation parity endpoints (open verses, battles, live, ads, merch)
  adCampaignCreatePost = apiClient.v1.ads.campaigns.$post,
  adCampaignsGet = apiClient.v1.ads.campaigns.$get,
  adCampaignSubmitPost = apiClient.v1.ads.campaigns[":campaignId"].submit.$post,
  adsWalletGet = apiClient.v1.ads.wallet.$get,
  battleChallengePost = apiClient.v1.battles.challenge.$post,
  battleChallengePatch = apiClient.v1.battles.challenges[":challengeId"].$patch,
  battleChallengeDelete =
    apiClient.v1.battles.challenges[":challengeId"].$delete,
  battleChallengesGet = apiClient.v1.battles.challenges.$get,
  battleOpponentsGet = apiClient.v1.battles.opponents.$get,
  liveExperienceCreatePost = apiClient.v1.live.experiences.index.$post,
  liveExperienceDelete = apiClient.v1.live.experiences[":experienceId"].$delete,
  liveStreamInputGet = apiClient.v1.live["cloudflare-stream"][":streamId"].$get,
  listeningPartyCreatePost = apiClient.v1["listening-parties"].index.$post,
  merchCatalogGet = apiClient.v1.merch.catalog.$get,
  merchDesignCreatePost = apiClient.v1.merch.designs.$post,
  merchDesignDelete = apiClient.v1.merch.designs[":id"].$delete,
  merchDesignPatch = apiClient.v1.merch.designs[":id"].$patch,
  merchDesignMockupsGet = apiClient.v1.merch.designs[":id"].mockups.$get,
  merchRetryMockupsPost =
    apiClient.v1.merch.designs[":id"]["retry-mockups"].$post,
  openVerseCreatePost = apiClient.v1["open-verses"].index.$post,
  trackAssetPost = apiClient.v1.tracks[":trackId"].assets.$post;

// ---------------------------------------------------------------------------
// Types (inferred from the canonical Hono RPC contract)
// ---------------------------------------------------------------------------

type TracksQuery = InferRequestType<typeof tracksGet>["query"];
type VideosQuery = InferRequestType<typeof videosGet>["query"];
type PublicProjectsQuery = InferRequestType<typeof publicProjectsGet>["query"];
type ArtistsQuery = InferRequestType<typeof artistsGet>["query"];
type PublicRegionQuery = InferRequestType<typeof liveExperiencesGet>["query"];
type OpenVersesQuery = InferRequestType<typeof openVersesGet>["query"];

export type UpdateMeProfileBody = InferRequestType<
  typeof meProfilePatch
>["json"];
export type NotificationSettings = InferResponseType<
  typeof meNotificationSettingsGet,
  200
>;
export type UpdateNotificationSettingsBody = InferRequestType<
  typeof meNotificationSettingsPatch
>["json"];
export type BillingCheckoutBody = InferRequestType<
  typeof billingCheckoutPost
>["json"];
export type BillingCheckoutResponse = InferResponseType<
  typeof billingCheckoutPost,
  200
>;
export type BillingPortalBody = InferRequestType<
  typeof billingPortalPost
>["json"];
export type BillingPortalResponse = InferResponseType<
  typeof billingPortalPost,
  200
>;

export type ProjectSummary = InferResponseType<typeof projectsGet, 200>[number];
export type ProjectDashboardDetail = InferResponseType<typeof projectGet, 200>;
export type CreateProjectBody = InferRequestType<
  typeof projectCreatePost
>["json"];
export type CreatedProjectResponse = InferResponseType<
  typeof projectCreatePost,
  201
>;
export type UpdateProjectBody = InferRequestType<typeof projectPatch>["json"];
export type PeopleSearchResult = InferResponseType<
  typeof peopleSearchGet,
  200
>[number];
export type CreateTrackBody = InferRequestType<typeof trackCreatePost>["json"];
export type FinalizeTrackUploadBody = InferRequestType<
  typeof trackFinalizeUploadPost
>["json"];
export type FinalizeTrackUploadResponse = InferResponseType<
  typeof trackFinalizeUploadPost,
  200
>;
export type CreatedTrackResponse = InferResponseType<
  typeof trackCreatePost,
  201
>;
export type SellerStatusResponse = InferResponseType<
  typeof sellerStatusGet,
  200
>;
export type MeDetail = InferResponseType<typeof meGet, 200>;
export type EntitlementSummary = InferResponseType<
  typeof meEntitlementsGet,
  200
>;
export type NetworkResponse = InferResponseType<typeof networkGet, 200>;
export type BattleKit = InferResponseType<typeof battleKitsGet, 200>[number];
export type BattleRecord = InferResponseType<typeof battleRecordGet, 200>;
export type BattleStat = InferResponseType<typeof battleStatsGet, 200>[number];
export type MyLiveExperience = InferResponseType<
  typeof liveMyExperiencesGet,
  200
>[number];
export type AnalyticsOverview = InferResponseType<
  typeof analyticsOverviewGet,
  200
>;
export type AnalyticsTimeseries = InferResponseType<
  typeof analyticsTimeseriesGet,
  200
>;
export type AnalyticsTracks = InferResponseType<typeof analyticsTracksGet, 200>;
export type AnalyticsAudience = InferResponseType<
  typeof analyticsAudienceGet,
  200
>;
export type ArtistEarningsOverview = InferResponseType<
  typeof analyticsEarningsGet,
  200
>;
export type PhysicalRelease = InferResponseType<
  typeof merchPhysicalReleasesGet,
  200
>[number];
export type OpenVersesPage = InferResponseType<typeof openVersesGet, 200>;
export type OpenVerseListing = OpenVersesPage["items"][number];
export type CreatedOpenVerseListing = InferResponseType<
  typeof openVerseCreatePost,
  201
>;
export type TrackAssetBody = InferRequestType<typeof trackAssetPost>["json"];

export type BattleFormat = "best_of_3" | "best_of_5" | "best_of_7";
export type BattleChallengeStatus =
  | "accepted"
  | "canceled"
  | "declined"
  | "expired"
  | "pending";
export interface BattleChallengeSummary {
  challengerUsername: string | null;
  createdAt: string;
  direction: "incoming" | "outgoing";
  expiresAt: string;
  format: BattleFormat;
  genre: string;
  id: string;
  message: string | null;
  opponentUsername: string | null;
  proposedDate: string | null;
  proposedTimeLabel: string | null;
  status: BattleChallengeStatus;
}
export interface BattleChallengesResponse {
  incoming: BattleChallengeSummary[];
  outgoing: BattleChallengeSummary[];
}
export interface BattleOpponent {
  genre: string | null;
  name: string;
  username: string;
}
export interface CreateBattleChallengeBody {
  format: BattleFormat;
  genre: string;
  message?: string;
  opponentUsername: string;
  proposedDate?: string;
  proposedTimeLabel?: string;
}

export type AdPlacement =
  | "audio_preroll"
  | "battle_boost"
  | "featured_rail"
  | "sponsored_queue"
  | "video_overlay"
  | "video_preroll";
export type AdCreativeFormat = "audio" | "image" | "video";
export type AdBillingType = "house" | "prepaid_wallet" | "upfront_recurring";
export type AdCampaignStatus =
  | "active"
  | "draft"
  | "exhausted_for_today"
  | "expired"
  | "paused"
  | "pending_review"
  | "rejected";
export interface AdWalletSummary {
  balanceCents: number;
  currency: string;
}
export interface AdCampaignSummary {
  allowConquest: boolean;
  billingType: AdBillingType;
  clickthroughUrl: string;
  creativeFormat: AdCreativeFormat;
  creativeImageUrl: string | null;
  creativeUrl: string;
  dailyBudgetCents: number;
  dailyImpressionCap: number;
  endDate: string | null;
  entityId: string | null;
  entityType: string | null;
  id: string;
  metrics: {
    clicks: number;
    cpcCents: number | null;
    cpmCents: number | null;
    ctrPercent: number;
    impressions: number;
    spendCents: number;
  };
  name: string;
  placement: AdPlacement;
  startDate: string;
  status: AdCampaignStatus;
  targets: { targetCode: string; targetType: "country" | "state" }[];
}
export interface CreateAdCampaignBody {
  allowConquest: boolean;
  billingType: AdBillingType;
  clickthroughUrl: string;
  creativeFormat: AdCreativeFormat;
  creativeImageUrl?: string;
  creativeUrl: string;
  dailyBudgetCents: number;
  dailyImpressionCap: number;
  endDate?: string;
  entityId?: string;
  entityType?: string;
  name: string;
  placement: AdPlacement;
  startDate?: string;
  targets: { targetCode: string; targetType: "country" | "state" }[];
}

export interface MerchCatalogProduct {
  brand: string | null;
  id: string;
  image: string | null;
  isDiscontinued: boolean;
  name: string;
  placements: Record<string, unknown>[];
  printAreas?: {
    dpi: number;
    height: number;
    placement: string;
    technique: string;
    width: number;
  }[];
  retailMaxCents: number;
  retailMinCents: number;
  type: string | null;
}
export interface MerchCatalogVariant {
  basePriceCents: number;
  catalogProductId: string;
  color: string | null;
  colorCode: string | null;
  id: string;
  image: string | null;
  inStock: boolean;
  name: string;
  size: string | null;
}
export interface MerchCatalogResponse {
  products: MerchCatalogProduct[];
  variants: MerchCatalogVariant[];
}
export interface MerchDesign {
  createdAt: string;
  description: string | null;
  designFileObjectKey: string;
  designFileUrl: string | null;
  editorConfig?: Record<string, unknown> | null;
  id: string;
  mockupCount: number;
  ownerUserId: string;
  placement: string;
  platformFeeBps: number;
  printfulCatalogProductId: string | null;
  printfulFileId: string | null;
  projectId: string | null;
  publishedAt: string | null;
  readyMockupCount: number;
  retailPriceCents: number;
  status: "archived" | "draft" | "published" | "ready";
  technique: string;
  title: string;
  trackId: string | null;
}
export interface MerchMockup {
  catalogVariantId: string;
  error: string | null;
  id: string;
  mockupUrl: string | null;
  status: "completed" | "failed" | "pending" | "queued";
}
export interface CreateMerchDesignBody {
  description?: string;
  designFileObjectKey: string;
  editorConfig?: Record<string, unknown>;
  placement: string;
  printfulCatalogProductId: string;
  projectId?: string;
  retailPriceCents: number;
  technique?: string;
  title: string;
  trackId?: string;
}
export interface UpdateMerchDesignBody {
  description?: string;
  designFileObjectKey?: string;
  editorConfig?: Record<string, unknown>;
  placement?: string;
  retailPriceCents?: number;
  status?: "archived" | "draft" | "published" | "ready";
  technique?: string;
  title?: string;
}

export interface LiveStreamInput {
  id: string;
  playbackUrl: string;
  rtmpsKey: string;
  rtmpsUrl: string;
  srtKey: string;
  srtUrl: string;
  status: string;
  title?: string;
}
export type CreateLiveExperienceBody = InferRequestType<
  typeof liveExperienceCreatePost
>["json"];
export type CreateLiveExperienceResponse = InferResponseType<
  typeof liveExperienceCreatePost,
  201
>;
export type CreateListeningPartyBody = InferRequestType<
  typeof listeningPartyCreatePost
>["json"];

export type TrackSummary = InferResponseType<typeof tracksGet, 200>[number];
export type TrackDetail = InferResponseType<typeof trackGet, 200>;
export type VideoSummary = InferResponseType<typeof videosGet, 200>[number];
export type VideoDetail = InferResponseType<typeof videoGet, 200>;
export type VideoComment = InferResponseType<
  typeof videoCommentsGet,
  200
>[number];
export type CreateVideoBody = InferRequestType<typeof videoCreatePost>["json"];
export type CreatedVideoResponse = InferResponseType<
  typeof videoCreatePost,
  201
>;
export type DirectVideoUploadBody = InferRequestType<
  typeof videoDirectUploadPost
>["json"];
export type DirectVideoUploadResponse = InferResponseType<
  typeof videoDirectUploadPost,
  201
>;
export type PublicProjectSummary = InferResponseType<
  typeof publicProjectsGet,
  200
>[number];
export type PublicProjectDetail = InferResponseType<
  typeof publicProjectGet,
  200
>;
export type ArtistSummary = InferResponseType<typeof artistsGet, 200>[number];
export type ArtistDetail = InferResponseType<typeof artistGet, 200>;
export type ArtistMedia = InferResponseType<typeof artistMediaGet, 200>;
export type BattleSummary = InferResponseType<typeof battlesGet, 200>[number];
export type BattleDetail = InferResponseType<typeof battleGet, 200>;
export type LiveExperienceSummary = InferResponseType<
  typeof liveExperiencesGet,
  200
>[number];
export type LiveExperienceDetail = InferResponseType<
  typeof liveExperienceGet,
  200
>;
export type ListeningPartySummary = InferResponseType<
  typeof listeningPartiesGet,
  200
>[number];
export type GenreSummary = InferResponseType<typeof genresGet, 200>[number];
export type LibraryOverview = InferResponseType<typeof libraryOverviewGet, 200>;
export type LibraryRecentTrack = InferResponseType<
  typeof libraryRecentGet,
  200
>[number];
export type LibrarySavedTrack = InferResponseType<
  typeof librarySavedGet,
  200
>[number];
export type LibraryWatchedItem = InferResponseType<
  typeof libraryWatchedGet,
  200
>[number];
export type PlaylistSummary = InferResponseType<
  typeof libraryPlaylistsGet,
  200
>[number];
export type PlaylistDetail = InferResponseType<typeof libraryPlaylistGet, 200>;
export type PurchasedCatalogItem = InferResponseType<
  typeof libraryPurchasesGet,
  200
>[number];
export type PurchasedCatalogDetail = InferResponseType<
  typeof libraryPurchaseGet,
  200
>;
export type CommunitySummary = InferResponseType<
  typeof communitiesGet,
  200
>[number];

export type {
  TracksQuery,
  VideosQuery,
  PublicProjectsQuery,
  ArtistsQuery,
  PublicRegionQuery,
};

// ---------------------------------------------------------------------------
// URL resolution: the API returns relative asset paths ("/v1/...", "/media/...")
// for some fields and absolute URLs for others.
// ---------------------------------------------------------------------------

export const resolveApiUrl = (url?: null | string): null | string => {
  if (!url) {
    return null;
  }
  if (/^https?:\/\//u.test(url)) {
    return url;
  }
  return `${API_BASE_URL}${url.startsWith("/") ? "" : "/"}${url}`;
};

// ---------------------------------------------------------------------------
// Query keys
// ---------------------------------------------------------------------------

const listKey = (scope: string, query: Record<string, unknown>) => [
    scope,
    pageKey(query),
  ],
  pageKey = (query: Record<string, unknown>) => {
    const { page, ...rest } = query;
    return [rest, page ?? 1] as const;
  };

// ---------------------------------------------------------------------------
// Tracks
// ---------------------------------------------------------------------------

export const useTracksQuery = (query: TracksQuery) =>
  useQuery({
    queryFn: async () => rpcJson(await tracksGet({ query })),
    queryKey: listKey("tracks", query),
  });

export const useTracksInfiniteQuery = (query: TracksQuery) => {
  const pageSize = Number(query.limit ?? 24);

  return useInfiniteQuery({
    getNextPageParam: (
      lastPage: TrackSummary[],
      allPages: TrackSummary[][]
    ) => {
      if (lastPage.length < pageSize) {
        return;
      }
      return allPages.length + 1;
    },
    initialPageParam: 1,
    queryFn: async ({ pageParam = 1 }) =>
      rpcJson(await tracksGet({ query: { ...query, page: pageParam } })),
    queryKey: [...listKey("tracks", query), "infinite"],
  });
};

export const useTrackQuery = (trackId: string) =>
  useQuery({
    enabled: trackId.length > 0,
    queryFn: async () =>
      rpcJson(await trackGet({ param: { trackId } })) as Promise<TrackDetail>,
    queryKey: ["track", trackId],
  });

// ---------------------------------------------------------------------------
// Videos
// ---------------------------------------------------------------------------

export const useVideosQuery = (query: VideosQuery) =>
  useQuery({
    queryFn: async () => rpcJson(await videosGet({ query })),
    queryKey: listKey("videos", query),
  });

export const useVideoQuery = (videoId: string) =>
  useQuery({
    enabled: videoId.length > 0,
    queryFn: async () =>
      rpcJson(await videoGet({ param: { videoId } })) as Promise<VideoDetail>,
    queryKey: ["video", videoId],
  });

export const useVideoCommentsQuery = (videoId: string) =>
  useQuery({
    enabled: videoId.length > 0,
    queryFn: async () =>
      rpcJson(await videoCommentsGet({ param: { videoId } })) as Promise<
        VideoComment[]
      >,
    queryKey: ["video", videoId, "comments"],
  });

// ---------------------------------------------------------------------------
// Public projects
// ---------------------------------------------------------------------------

export const usePublicProjectsQuery = (query: PublicProjectsQuery) =>
  useQuery({
    queryFn: async () => rpcJson(await publicProjectsGet({ query })),
    queryKey: listKey("projects", query),
  });

export const usePublicProjectQuery = (projectId: string) =>
  useQuery({
    enabled: projectId.length > 0,
    queryFn: async () =>
      rpcJson(
        await publicProjectGet({ param: { projectId } })
      ) as Promise<PublicProjectDetail>,
    queryKey: ["project", projectId],
  });

// ---------------------------------------------------------------------------
// Artists
// ---------------------------------------------------------------------------

export const useArtistsQuery = (query: ArtistsQuery) =>
  useQuery({
    queryFn: async () => rpcJson(await artistsGet({ query })),
    queryKey: listKey("artists", query),
  });

export const useArtistsInfiniteQuery = (query: ArtistsQuery) => {
  const pageSize = Number(query.limit ?? 24);

  return useInfiniteQuery({
    getNextPageParam: (
      lastPage: ArtistSummary[],
      allPages: ArtistSummary[][]
    ) => {
      if (lastPage.length < pageSize) {
        return;
      }
      return allPages.length + 1;
    },
    initialPageParam: 1,
    queryFn: async ({ pageParam = 1 }) =>
      rpcJson(await artistsGet({ query: { ...query, page: pageParam } })),
    queryKey: [...listKey("artists", query), "infinite"],
  });
};

export const useArtistQuery = (username: string) =>
  useQuery({
    enabled: username.length > 0,
    queryFn: async () =>
      rpcJson(
        await artistGet({ param: { username } })
      ) as Promise<ArtistDetail>,
    queryKey: ["artist", username],
  });

export const useArtistMediaQuery = (username: string) =>
  useQuery({
    enabled: username.length > 0,
    queryFn: async () =>
      rpcJson(
        await artistMediaGet({ param: { username } })
      ) as Promise<ArtistMedia>,
    queryKey: ["artist", username, "media"],
  });

// ---------------------------------------------------------------------------
// Live: battles, streams, listening parties, genres
// ---------------------------------------------------------------------------

export const useBattlesQuery = (query: PublicRegionQuery) =>
  useQuery({
    queryFn: async () => rpcJson(await battlesGet({ query })),
    queryKey: listKey("battles", query),
    refetchInterval: 15_000,
  });

export const useBattleQuery = (battleId: string) =>
  useQuery({
    enabled: battleId.length > 0,
    queryFn: async () =>
      rpcJson(
        await battleGet({ param: { battleId } })
      ) as Promise<BattleDetail>,
    queryKey: ["battle", battleId],
  });

export const useLiveExperienceQuery = (experienceId: string) =>
  useQuery({
    enabled: experienceId.length > 0,
    queryFn: async () =>
      rpcJson(
        await liveExperienceGet({ param: { experienceId } })
      ) as Promise<LiveExperienceDetail>,
    queryKey: ["live-experience", experienceId],
  });

export const usePublicLiveExperiencesQuery = (
  kind: "party" | "stream",
  query: PublicRegionQuery
) =>
  useQuery({
    queryFn: async () =>
      rpcJson(await liveExperiencesGet({ query: { kind, ...query } })),
    queryKey: [...listKey("live-experiences", query), kind],
    refetchInterval: 10_000,
  });

export const useListeningPartiesQuery = (query: PublicRegionQuery) =>
    useQuery({
      queryFn: async () => rpcJson(await listeningPartiesGet({ query })),
      queryKey: listKey("listening-parties", query),
    }),
  /** Party detail is served through the list endpoint; select by id. */
  useListeningPartyQuery = (partyId: string) =>
    useQuery({
      enabled: partyId.length > 0,
      queryFn: async () => {
        const parties = (await rpcJson(
            await listeningPartiesGet({
              query: { region: "all", regionType: "global" },
            })
          )) as ListeningPartySummary[],
          party = parties.find((entry) => entry.id === partyId);
        if (party === undefined) {
          throw new NativeApiError("Listening party not found", 404);
        }
        return party;
      },
      queryKey: ["listening-party", partyId],
    }),
  useGenresQuery = () =>
    useQuery({
      queryFn: async () =>
        rpcJson(await genresGet({})) as Promise<GenreSummary[]>,
      queryKey: ["genres"],
      staleTime: 60 * 60 * 1000,
    });

/* --- Discover redesign hooks (five public tabs) --- */

const PUBLIC_SCOPE = { scope: "public" } as const,
  searchGet = apiClient.v1.search.$get;

export interface DiscoverRegionQuery {
  region: string;
  regionType: "global" | "north-america";
}

export const useDiscoverTopSongsQuery = (region: DiscoverRegionQuery) =>
  useQuery({
    queryFn: async () =>
      rpcJson(
        await tracksGet({
          query: {
            ...PUBLIC_SCOPE,
            limit: 10,
            region: region.region,
            regionType: region.regionType,
            sort: "plays-desc",
          },
        })
      ),
    queryKey: ["native", "discover", "top-songs", region],
  });

export const useDiscoverNewReleasesQuery = (region: DiscoverRegionQuery) =>
  useQuery({
    queryFn: async () =>
      rpcJson(
        await tracksGet({
          query: {
            ...PUBLIC_SCOPE,
            limit: 10,
            region: region.region,
            regionType: region.regionType,
            sort: "date-desc",
          },
        })
      ),
    queryKey: ["native", "discover", "new-releases", region],
  });

export const useDiscoverTopArtistsQuery = (region: DiscoverRegionQuery) =>
  useQuery({
    queryFn: async () =>
      rpcJson(
        await artistsGet({
          query: {
            category: "top",
            limit: 10,
            region: region.region,
            regionType: region.regionType,
            sort: "rank-asc",
          },
        })
      ),
    queryKey: ["native", "discover", "top-artists", region],
  });

export const useDiscoverVideosQuery = (region: DiscoverRegionQuery) =>
  useQuery({
    queryFn: async () =>
      rpcJson(
        await videosGet({
          query: {
            ...PUBLIC_SCOPE,
            limit: 10,
            region: region.region,
            regionType: region.regionType,
          },
        })
      ),
    queryKey: ["native", "discover", "videos", region],
  });

export const useDiscoverProjectsQuery = (region: DiscoverRegionQuery) =>
  useQuery({
    queryFn: async () =>
      rpcJson(
        await publicProjectsGet({
          query: {
            limit: 10,
            region: region.region,
            regionType: region.regionType,
            sort: "date-desc",
          },
        })
      ),
    queryKey: ["native", "discover", "projects", region],
  });

export const useDiscoverBattlesQuery = (region: DiscoverRegionQuery) =>
  useQuery({
    queryFn: async () =>
      rpcJson(
        await battlesGet({
          query: {
            ...PUBLIC_SCOPE,
            limit: 10,
            region: region.region,
            regionType: region.regionType,
          },
        })
      ),
    queryKey: ["native", "discover", "battles", region],
  });

export const useDiscoverStreamsQuery = (region: DiscoverRegionQuery) =>
  useQuery({
    queryFn: async () =>
      rpcJson(
        await liveExperiencesGet({
          query: {
            ...PUBLIC_SCOPE,
            kind: "stream",
            region: region.region,
            regionType: region.regionType,
          },
        })
      ),
    queryKey: ["native", "discover", "streams", region],
  });

export const useDiscoverPartiesQuery = (region: DiscoverRegionQuery) =>
  useQuery({
    queryFn: async () =>
      rpcJson(
        await listeningPartiesGet({
          query: {
            ...PUBLIC_SCOPE,
            limit: 10,
            region: region.region,
            regionType: region.regionType,
          },
        })
      ),
    queryKey: ["native", "discover", "parties", region],
  });

export type NativeSearchResult = InferResponseType<typeof searchGet, 200>;

export const useNativeSearchQuery = (q: string) =>
  useQuery({
    enabled: q.trim().length >= 2,
    queryFn: async () =>
      rpcJson(
        await searchGet({ query: { limit: "12", q: q.trim(), type: "all" } })
      ),
    queryKey: ["native", "search", q.trim()],
  });

// ---------------------------------------------------------------------------
// Dashboard (authenticated): session-gated hooks for the artist's own data
// ---------------------------------------------------------------------------

export const useMeQuery = (enabled: boolean) =>
  useQuery({
    enabled,
    queryFn: async () => rpcJson(await meGet()) as Promise<MeDetail>,
    queryKey: ["me"],
    staleTime: 60 * 1000,
  });

/**
 * Loads the signed-in artist's profile so creation forms can preselect the
 * artist's own primary genre in the genre dropdown.
 */
export const useArtistDefaultGenreQuery = (enabled: boolean) => {
  const meQuery = useMeQuery(enabled),
    username = meQuery.data?.user.username?.trim() ?? "";

  return useArtistQuery(username);
};

export const useMeEntitlementsQuery = (enabled: boolean) =>
  useQuery({
    enabled,
    queryFn: async () =>
      rpcJson(await meEntitlementsGet()) as Promise<EntitlementSummary>,
    queryKey: ["me", "entitlements"],
    staleTime: 60 * 1000,
  });

export const useMeNotificationSettingsQuery = (enabled: boolean) =>
  useQuery({
    enabled,
    queryFn: async () =>
      rpcJson(
        await meNotificationSettingsGet()
      ) as Promise<NotificationSettings>,
    queryKey: ["me", "notification-settings"],
    staleTime: 60 * 1000,
  });

export const useUpdateMeProfileMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (body: UpdateMeProfileBody) =>
      rpcJson(await meProfilePatch({ json: body })),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["me"] }),
        queryClient.invalidateQueries({ queryKey: ["artists"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard", "network"] }),
      ]);
    },
  });
};

export const useUpdateMeNotificationSettingsMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (body: UpdateNotificationSettingsBody) =>
      rpcJson(
        await meNotificationSettingsPatch({ json: body })
      ) as Promise<NotificationSettings>,
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["me", "notification-settings"],
      });
    },
  });
};

export const useBillingCheckoutMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (
      body: BillingCheckoutBody
    ): Promise<BillingCheckoutResponse> =>
      rpcJson(
        await billingCheckoutPost({ json: body })
      ) as Promise<BillingCheckoutResponse>,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["me", "entitlements"] });
    },
  });
};

export const useBillingPortalMutation = () =>
  useMutation({
    mutationFn: async (
      body: BillingPortalBody
    ): Promise<BillingPortalResponse> =>
      rpcJson(
        await billingPortalPost({ json: body })
      ) as Promise<BillingPortalResponse>,
  });

export const useDashboardTracksQuery = (enabled: boolean) =>
  useQuery({
    enabled,
    queryFn: async () =>
      rpcJson(await tracksGet({ query: {} })) as Promise<TrackSummary[]>,
    queryKey: ["dashboard", "tracks"],
  });

export const useSellerStatusQuery = (enabled: boolean) =>
  useQuery({
    enabled,
    queryFn: async () =>
      rpcJson(await sellerStatusGet()) as Promise<SellerStatusResponse>,
    queryKey: ["seller", "status"],
    staleTime: 60 * 1000,
  });

export const useCreateTrackMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (body: CreateTrackBody) =>
      rpcJson(
        await trackCreatePost({ json: body })
      ) as Promise<CreatedTrackResponse>,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["dashboard", "tracks"] }),
        queryClient.invalidateQueries({ queryKey: ["me"] }),
      ]);
    },
  });
};

export const useFinalizeTrackUploadMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      body,
      trackId,
    }: {
      body: FinalizeTrackUploadBody;
      trackId: string;
    }) =>
      rpcJson(
        await trackFinalizeUploadPost({ json: body, param: { trackId } })
      ) as Promise<FinalizeTrackUploadResponse>,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["dashboard", "tracks"] }),
        queryClient.invalidateQueries({ queryKey: ["me"] }),
      ]);
    },
  });
};

export const useDashboardProjectsQuery = (enabled: boolean) =>
  useQuery({
    enabled,
    queryFn: async () =>
      rpcJson(await projectsGet()) as Promise<ProjectSummary[]>,
    queryKey: ["dashboard", "projects"],
  });

export const usePeopleSearchQuery = (q: string) => {
  const trimmed = q.trim();

  return useQuery({
    enabled: trimmed.length >= 2,
    queryFn: async () =>
      rpcJson(
        await peopleSearchGet({ query: { limit: "8", q: trimmed } })
      ) as Promise<PeopleSearchResult[]>,
    queryKey: ["people", "search", trimmed],
    staleTime: 30 * 1000,
  });
};

export const fetchProjectDetail = async (
  projectId: string
): Promise<ProjectDashboardDetail> =>
  rpcJson(
    await projectGet({ param: { projectId } })
  ) as Promise<ProjectDashboardDetail>;

export const useCreateProjectMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (body: CreateProjectBody) =>
      rpcJson(
        await projectCreatePost({ json: body })
      ) as Promise<CreatedProjectResponse>,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["dashboard", "projects"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard", "tracks"] }),
        queryClient.invalidateQueries({ queryKey: ["me"] }),
      ]);
    },
  });
};

export const useUpdateProjectMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      body,
      projectId,
    }: {
      body: UpdateProjectBody;
      projectId: string;
    }) =>
      rpcJson(
        await projectPatch({ json: body, param: { projectId } })
      ) as Promise<ProjectDashboardDetail>,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["dashboard", "projects"] }),
        queryClient.invalidateQueries({ queryKey: ["me"] }),
      ]);
    },
  });
};

export const useDashboardVideosQuery = (enabled: boolean) =>
  useQuery({
    enabled,
    queryFn: async () =>
      rpcJson(await videosGet({ query: { scope: "dashboard" } })) as Promise<
        VideoSummary[]
      >,
    queryKey: ["dashboard", "videos"],
  });

const invalidateVideoLists = async (
  queryClient: ReturnType<typeof useQueryClient>
) => {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["dashboard", "videos"] }),
    queryClient.invalidateQueries({ queryKey: ["videos"] }),
    queryClient.invalidateQueries({ queryKey: ["me"] }),
  ]);
};

export const useCreateVideoMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (body: CreateVideoBody) =>
      rpcJson(
        await videoCreatePost({ json: body })
      ) as Promise<CreatedVideoResponse>,
    onSuccess: () => invalidateVideoLists(queryClient),
  });
};

export const useCreateDirectVideoUploadMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (body: DirectVideoUploadBody) =>
      rpcJson(
        await videoDirectUploadPost({ json: body })
      ) as Promise<DirectVideoUploadResponse>,
    onSuccess: () => invalidateVideoLists(queryClient),
  });
};

export const useNetworkQuery = (enabled: boolean) =>
  useQuery({
    enabled,
    queryFn: async () =>
      rpcJson(await networkGet()) as Promise<NetworkResponse>,
    queryKey: ["dashboard", "network"],
  });

export const useOpenVersesInfiniteQuery = (
  enabled: boolean,
  query: OpenVersesQuery
) =>
  useInfiniteQuery({
    enabled,
    getNextPageParam: (lastPage: OpenVersesPage) =>
      lastPage.nextCursor ?? undefined,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) =>
      rpcJson(
        await openVersesGet({ query: { ...query, cursor: pageParam } })
      ) as Promise<OpenVersesPage>,
    queryKey: ["dashboard", "open-verses", query],
  });

export const useBattleRecordQuery = (enabled = true) =>
  useQuery({
    enabled,
    queryFn: async () =>
      rpcJson(await battleRecordGet()) as Promise<BattleRecord>,
    queryKey: ["battles", "record"],
  });

export const useBattleStatsQuery = (enabled = true) =>
  useQuery({
    enabled,
    queryFn: async () =>
      rpcJson(await battleStatsGet()) as Promise<BattleStat[]>,
    queryKey: ["battles", "stats"],
  });

export const useBattleKitsQuery = ({
  enabled = true,
}: { enabled?: boolean } = {}) =>
  useQuery({
    enabled,
    queryFn: async () =>
      rpcJson(await battleKitsGet({ query: {} })) as Promise<BattleKit[]>,
    queryKey: ["battles", "kits"],
  });

export const useMyLiveExperiencesQuery = (enabled = true) =>
  useQuery({
    enabled,
    queryFn: async () =>
      rpcJson(await liveMyExperiencesGet()) as Promise<MyLiveExperience[]>,
    queryKey: ["live", "experiences", "me"],
    refetchInterval: 5000,
  });

export const useAnalyticsOverviewQuery = (enabled = true) =>
  useQuery({
    enabled,
    queryFn: async (): Promise<AnalyticsOverview> =>
      rpcJson(await analyticsOverviewGet()),
    queryKey: ["analytics", "overview"],
  });

export const useAnalyticsTimeseriesQuery = (
  metric: "plays" | "qualified_streams" | "unique_listeners" = "plays",
  range: "7d" | "28d" | "90d" | "12m" = "7d",
  enabled = true
) =>
  useQuery({
    enabled,
    queryFn: async (): Promise<AnalyticsTimeseries> =>
      rpcJson(
        await analyticsTimeseriesGet({
          query: { metric, range, scope: "platform" },
        })
      ),
    queryKey: ["analytics", "timeseries", metric, range],
  });

export const useAnalyticsTracksQuery = (enabled = true) =>
  useQuery({
    enabled,
    queryFn: async (): Promise<AnalyticsTracks> =>
      rpcJson(await analyticsTracksGet()),
    queryKey: ["analytics", "tracks"],
  });

export const useAnalyticsAudienceQuery = (enabled = true) =>
  useQuery({
    enabled,
    queryFn: async (): Promise<AnalyticsAudience> =>
      rpcJson(await analyticsAudienceGet()),
    queryKey: ["analytics", "audience"],
  });

export const useArtistEarningsQuery = (enabled = true) =>
  useQuery({
    enabled,
    queryFn: async (): Promise<ArtistEarningsOverview> =>
      rpcJson(await analyticsEarningsGet()),
    queryKey: ["analytics", "earnings"],
  });

export const usePhysicalReleasesQuery = (enabled = true) =>
  useQuery({
    enabled,
    queryFn: async (): Promise<PhysicalRelease[]> =>
      rpcJson(await merchPhysicalReleasesGet()),
    queryKey: ["merch", "physical-releases"],
  });

export const useMerchDesignsQuery = (enabled = true) =>
  useQuery({
    enabled,
    queryFn: async (): Promise<MerchDesign[]> =>
      (await rpcJson(await merchDesignsGet())) as unknown as MerchDesign[],
    queryKey: ["merch", "designs"],
    refetchInterval: (query) =>
      query.state.data?.some(
        (design) =>
          design.status !== "published" &&
          design.status !== "archived" &&
          design.mockupCount > design.readyMockupCount &&
          Date.now() - new Date(design.createdAt).getTime() < 120_000
      )
        ? 5000
        : false,
  });

export type NativeMerchCategory = "Accessories" | "Apparel" | "Home & living";

export interface PublicMerchDesign {
  artistName: string | null;
  artistUsername: string | null;
  brand?: string | null;
  catalogProductId: string;
  catalogProductName?: string | null;
  category?: NativeMerchCategory;
  description: string | null;
  id: string;
  mockups?: {
    catalogVariantId: string;
    mockupUrl: string;
  }[];
  placement?: string;
  previewMockupUrl: string | null;
  productType?: string | null;
  projectId: string | null;
  publishedAt?: string | null;
  retailPriceCents: number;
  technique?: string;
  title: string;
  trackId: string | null;
  variantDetails: {
    color: string | null;
    colorCode: string | null;
    id: string;
    inStock: boolean;
    mockupUrl?: string | null;
    size: string | null;
  }[];
}

export interface PublicPhysicalSiblingFormat {
  id: string;
  includesDigitalDownload: boolean;
  mediaFormat: "cd" | "digital" | "dvd" | "vinyl_12" | "vinyl_7";
  retailPriceCents: number;
  title: string;
}

export interface PublicPhysicalRelease {
  artistName: string | null;
  artistUsername: string | null;
  coverArtUrl: string | null;
  createdAt: string;
  currency: string;
  description: string | null;
  genreName: string | null;
  genreSlug: string | null;
  id: string;
  includesDigitalDownload: boolean;
  mediaFormat: "cd" | "dvd" | "vinyl_12" | "vinyl_7";
  projectId: string | null;
  projectTitle: string | null;
  retailPriceCents: number;
  siblingFormats: PublicPhysicalSiblingFormat[];
  title: string;
  trackId: string | null;
  videoId: string | null;
}

export const usePublicMerchQuery = (
  filters?: {
    artistUsername?: string;
    limit?: number;
  },
  enabled = true
) =>
  useQuery({
    enabled,
    queryFn: async () =>
      (await rpcJson(
        await publicMerchGet({
          query: {
            ...(filters?.artistUsername
              ? { artistUsername: filters.artistUsername }
              : {}),
            ...(filters?.limit ? { limit: String(filters.limit) } : {}),
          },
        })
      )) as unknown as PublicMerchDesign[],
    queryKey: [
      "public",
      "merch",
      filters?.artistUsername ?? "",
      filters?.limit ?? 48,
    ],
  });

export const usePublicMerchDesignQuery = (designId: string, enabled = true) =>
  useQuery({
    enabled: enabled && designId.length > 0,
    queryFn: async () =>
      (await rpcJson(
        await publicMerchDesignGet({ param: { designId } })
      )) as unknown as PublicMerchDesign,
    queryKey: ["public", "merch", "design", designId],
  });

export const usePublicPhysicalReleasesQuery = (
  filters?: {
    artistUsername?: string;
    limit?: number;
    mediaFormat?: "cd" | "dvd" | "vinyl_12" | "vinyl_7";
  },
  enabled = true
) =>
  useQuery({
    enabled,
    queryFn: async () =>
      (await rpcJson(
        await publicPhysicalReleasesGet({
          query: {
            ...(filters?.artistUsername
              ? { artistUsername: filters.artistUsername }
              : {}),
            ...(filters?.limit ? { limit: String(filters.limit) } : {}),
            ...(filters?.mediaFormat
              ? { mediaFormat: filters.mediaFormat }
              : {}),
          },
        })
      )) as unknown as PublicPhysicalRelease[],
    queryKey: [
      "public",
      "physical-releases",
      filters?.artistUsername ?? "",
      filters?.mediaFormat ?? "",
      filters?.limit ?? 48,
    ],
  });

export const usePublicPhysicalReleaseQuery = (
  releaseId: string,
  enabled = true
) =>
  useQuery({
    enabled: enabled && releaseId.length > 0,
    queryFn: async () =>
      (await rpcJson(
        await publicPhysicalReleaseGet({ param: { releaseId } })
      )) as unknown as PublicPhysicalRelease,
    queryKey: ["public", "physical-releases", "detail", releaseId],
  });

// ---------------------------------------------------------------------------
// Library & Community queries & mutations
// ---------------------------------------------------------------------------

export const useLibraryOverviewQuery = () =>
  useQuery({
    queryFn: async () =>
      rpcJson(await libraryOverviewGet()) as Promise<LibraryOverview>,
    queryKey: ["library", "overview"],
  });

export const useLibraryRecentQuery = () =>
  useQuery({
    queryFn: async () =>
      rpcJson(await libraryRecentGet()) as Promise<LibraryRecentTrack[]>,
    queryKey: ["library", "recent"],
  });

export const useLibrarySavedQuery = () =>
  useQuery({
    queryFn: async () =>
      rpcJson(await librarySavedGet()) as Promise<LibrarySavedTrack[]>,
    queryKey: ["library", "saved"],
  });

export const useLibraryWatchedQuery = () =>
  useQuery({
    queryFn: async () =>
      rpcJson(await libraryWatchedGet()) as Promise<LibraryWatchedItem[]>,
    queryKey: ["library", "watched"],
  });

export const useLibraryPlaylistsQuery = () =>
  useQuery({
    queryFn: async () =>
      rpcJson(await libraryPlaylistsGet()) as Promise<PlaylistSummary[]>,
    queryKey: ["library", "playlists"],
  });

export const useLibraryPlaylistQuery = (id: string) =>
  useQuery({
    enabled: id.length > 0,
    queryFn: async () =>
      rpcJson(
        await libraryPlaylistGet({ param: { id } })
      ) as Promise<PlaylistDetail>,
    queryKey: ["library", "playlist", id],
  });

export const useLibraryPurchasesQuery = () =>
  useQuery({
    queryFn: async () =>
      rpcJson(await libraryPurchasesGet()) as Promise<PurchasedCatalogItem[]>,
    queryKey: ["library", "purchases"],
  });

export const useLibraryPurchaseDetailQuery = (purchaseId: string) =>
  useQuery({
    enabled: purchaseId.length > 0,
    queryFn: async () =>
      rpcJson(
        await libraryPurchaseGet({ param: { purchaseId } })
      ) as Promise<PurchasedCatalogDetail>,
    queryKey: ["library", "purchase", purchaseId],
  });

export const useToggleSaveTrackMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (trackId: string) =>
      rpcJson(await librarySaveTrackPost({ param: { trackId } })) as Promise<{
        saved: boolean;
        trackId: string;
      }>,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["library", "saved"] }),
        queryClient.invalidateQueries({ queryKey: ["library", "overview"] }),
      ]);
    },
  });
};

export const useRemoveSavedTrackMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (trackId: string) =>
      rpcJson(await librarySaveTrackDelete({ param: { trackId } })) as Promise<{
        saved: boolean;
        trackId: string;
      }>,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["library", "saved"] }),
        queryClient.invalidateQueries({ queryKey: ["library", "overview"] }),
      ]);
    },
  });
};

export const useCreatePlaylistMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      description,
      isPublic = false,
      projectIds = [],
      title,
      trackIds = [],
    }: {
      description?: string;
      isPublic?: boolean;
      projectIds?: string[];
      title: string;
      trackIds?: string[];
    }) => {
      const created = (await rpcJson(
        await libraryPlaylistsPost({
          json: {
            description: description?.trim() || undefined,
            isPublic,
            title: title.trim(),
          },
        })
      )) as PlaylistSummary;

      const resolvedTrackIds = new Set<string>(trackIds);
      for (const projectId of projectIds) {
        const project = (await rpcJson(
          await publicProjectGet({ param: { projectId } })
        )) as PublicProjectDetail;
        for (const projectTrack of project.tracks ?? []) {
          resolvedTrackIds.add(projectTrack.id);
        }
      }

      for (const trackId of resolvedTrackIds) {
        await rpcJson(
          await libraryPlaylistTracksPost({
            json: { trackId },
            param: { id: created.id },
          })
        );
      }

      return created;
    },
    onSuccess: async (created) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["library", "playlists"] }),
        queryClient.invalidateQueries({ queryKey: ["library", "overview"] }),
        queryClient.invalidateQueries({
          queryKey: ["library", "playlist", created.id],
        }),
      ]);
    },
  });
};

export const useDeletePlaylistMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) =>
      rpcJson(await libraryPlaylistDelete({ param: { id } })) as Promise<{
        deleted: boolean;
      }>,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["library", "playlists"] }),
        queryClient.invalidateQueries({ queryKey: ["library", "overview"] }),
      ]);
    },
  });
};

export const useAddPlaylistItemsMutation = (playlistId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      projectIds = [],
      trackIds = [],
    }: {
      projectIds?: string[];
      trackIds?: string[];
    }) => {
      const resolvedTrackIds = new Set<string>(trackIds);

      for (const projectId of projectIds) {
        const project = (await rpcJson(
          await publicProjectGet({ param: { projectId } })
        )) as PublicProjectDetail;
        for (const projectTrack of project.tracks ?? []) {
          resolvedTrackIds.add(projectTrack.id);
        }
      }

      let addedCount = 0;
      for (const trackId of resolvedTrackIds) {
        await rpcJson(
          await libraryPlaylistTracksPost({
            json: { trackId },
            param: { id: playlistId },
          })
        );
        addedCount += 1;
      }

      return { addedCount, trackIds: [...resolvedTrackIds] };
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["library", "playlist", playlistId],
        }),
        queryClient.invalidateQueries({ queryKey: ["library", "playlists"] }),
        queryClient.invalidateQueries({ queryKey: ["library", "overview"] }),
      ]);
    },
  });
};

export const useRemovePlaylistTrackMutation = (playlistId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (trackId: string) =>
      rpcJson(
        await libraryPlaylistTrackDelete({
          param: { id: playlistId, trackId },
        })
      ) as Promise<{ removed: boolean }>,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["library", "playlist", playlistId],
        }),
        queryClient.invalidateQueries({ queryKey: ["library", "playlists"] }),
        queryClient.invalidateQueries({ queryKey: ["library", "overview"] }),
      ]);
    },
  });
};

export const useCommunitiesQuery = (
  query: {
    access?: "all" | "free" | "paid";
    genre?: string;
    q?: string;
    sort?: "activity-desc" | "members-desc" | "newest-desc" | "name-asc";
  } = {}
) =>
  useQuery({
    queryFn: async () =>
      rpcJson(await communitiesGet({ query })) as Promise<CommunitySummary[]>,
    queryKey: ["communities", query],
  });

export type ConversationSummary = InferResponseType<
  typeof conversationsGet,
  200
>[number];
export type MessageSummary = InferResponseType<
  typeof conversationMessagesGet,
  200
>[number];
export type FriendSummary = InferResponseType<typeof friendsGet, 200>[number];

export const useConversationsQuery = (enabled = true) =>
  useQuery({
    enabled,
    queryFn: async () =>
      rpcJson(await conversationsGet()) as Promise<ConversationSummary[]>,
    queryKey: ["messages", "conversations"],
    refetchInterval: 10_000,
  });

export const useConversationMessagesQuery = (
  conversationId: string,
  enabled = true
) =>
  useQuery({
    enabled: enabled && Boolean(conversationId),
    queryFn: async () =>
      rpcJson(
        await conversationMessagesGet({
          param: { conversationId },
        })
      ) as Promise<MessageSummary[]>,
    queryKey: ["messages", "conversation", conversationId],
    refetchInterval: 5000,
  });

export const useSendMessageMutation = (conversationId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      attachments = [],
      body,
    }: {
      attachments?: {
        displayName: string;
        mimeType?: string;
        sourceProjectId?: string;
        sourceTrackId?: string;
        url: string;
      }[];
      body: string;
    }) =>
      rpcJson(
        await conversationMessagesPost({
          json: { attachments, body },
          param: { conversationId },
        })
      ) as Promise<MessageSummary>,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["messages", "conversation", conversationId],
        }),
        queryClient.invalidateQueries({
          queryKey: ["messages", "conversations"],
        }),
      ]);
    },
  });
};

export const useMarkConversationReadMutation = (conversationId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () =>
      rpcJson(
        await conversationReadPost({
          param: { conversationId },
        })
      ) as Promise<{ readAt: string; success: boolean }>,
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["messages", "conversations"],
      });
    },
  });
};

export const useFriendsQuery = (enabled = true) =>
  useQuery({
    enabled,
    queryFn: async () =>
      rpcJson(await friendsGet()) as Promise<FriendSummary[]>,
    queryKey: ["messages", "friends"],
  });

// ---------------------------------------------------------------------------
// Creation parity mutations and queries
// ---------------------------------------------------------------------------

export const useTrackAssetMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      body,
      trackId,
    }: {
      body: TrackAssetBody;
      trackId: string;
    }) => rpcJson(await trackAssetPost({ json: body, param: { trackId } })),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["dashboard", "tracks"],
      });
    },
  });
};

type OpenVerseCreateBody = InferRequestType<typeof openVerseCreatePost>["json"];

export const useCreateOpenVerseMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (body: OpenVerseCreateBody) =>
      rpcJson(
        await openVerseCreatePost({ json: body })
      ) as Promise<CreatedOpenVerseListing>,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["open-verses"] }),
        queryClient.invalidateQueries({
          queryKey: ["dashboard", "tracks"],
        }),
      ]);
    },
  });
};

export const useBattleChallengesQuery = (enabled = true) =>
  useQuery({
    enabled,
    queryFn: async () =>
      rpcJson(await battleChallengesGet()) as Promise<BattleChallengesResponse>,
    queryKey: ["battles", "challenges"],
  });

export const useBattleOpponentsQuery = ({
  genre,
  q,
}: {
  genre: string;
  q: string;
}) => {
  const normalizedQuery = q.trim().replace(/^@+/u, "");

  return useQuery({
    enabled: normalizedQuery.length >= 2,
    queryFn: async () =>
      rpcJson(
        await battleOpponentsGet({
          query: {
            ...(genre ? { genre } : {}),
            q: normalizedQuery,
          },
        })
      ) as Promise<BattleOpponent[]>,
    queryKey: ["battle-opponents", genre, normalizedQuery],
    staleTime: 15_000,
  });
};

export const useCreateBattleChallengeMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (body: CreateBattleChallengeBody) =>
      rpcJson(await battleChallengePost({ json: body })),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["battles", "challenges"],
      });
    },
  });
};

export const useUpdateBattleChallengeMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      challengeId,
      status,
    }: {
      challengeId: string;
      status: "accepted" | "canceled" | "declined";
    }) =>
      rpcJson(
        await battleChallengePatch({
          json: { status },
          param: { challengeId },
        })
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["battles", "challenges"],
      });
    },
  });
};

export const useDeleteBattleChallengeMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (challengeId: string) =>
      rpcJson(await battleChallengeDelete({ param: { challengeId } })),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["battles", "challenges"],
      });
    },
  });
};

export const useCreateListeningPartyMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (body: CreateListeningPartyBody) =>
      rpcJson(
        await listeningPartyCreatePost({ json: body })
      ) as Promise<ListeningPartySummary>,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["listening-parties"] }),
        queryClient.invalidateQueries({
          queryKey: ["live", "experiences", "me"],
        }),
      ]);
    },
  });
};

export const useDeleteLiveExperienceMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (experienceId: string) =>
      rpcJson(await liveExperienceDelete({ param: { experienceId } })),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["live", "experiences", "me"],
        }),
        queryClient.invalidateQueries({ queryKey: ["listening-parties"] }),
      ]);
    },
  });
};

export const useCreateLiveExperienceMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (body: CreateLiveExperienceBody) =>
      rpcJson(
        await liveExperienceCreatePost({ json: body })
      ) as Promise<CreateLiveExperienceResponse>,
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["live", "experiences", "me"],
      });
    },
  });
};

export const useLiveStreamInputQuery = (
  streamId: string | null,
  enabled = true
) =>
  useQuery({
    enabled: enabled && Boolean(streamId),
    queryFn: async () =>
      rpcJson(
        await liveStreamInputGet({ param: { streamId: streamId ?? "" } })
      ) as Promise<LiveStreamInput>,
    queryKey: ["live", "stream-input", streamId],
    refetchInterval: enabled && streamId ? 5000 : false,
  });

export const useAdWalletQuery = (enabled = true) =>
  useQuery({
    enabled,
    queryFn: async () =>
      rpcJson(await adsWalletGet()) as unknown as Promise<AdWalletSummary>,
    queryKey: ["ads", "wallet"],
  });

export const useAdCampaignsQuery = (enabled = true) =>
  useQuery({
    enabled,
    queryFn: async () =>
      (await rpcJson(await adCampaignsGet())) as unknown as AdCampaignSummary[],
    queryKey: ["ads", "campaigns"],
  });

export const useCreateAdCampaignMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (body: CreateAdCampaignBody) =>
      (await rpcJson(
        await adCampaignCreatePost({
          json: body as unknown as Record<string, unknown>,
        })
      )) as unknown as AdCampaignSummary,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["ads", "campaigns"] });
    },
  });
};

export const useSubmitAdCampaignMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (campaignId: string) =>
      rpcJson(await adCampaignSubmitPost({ param: { campaignId } })),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["ads", "campaigns"] });
    },
  });
};

export const useMerchCatalogQuery = (enabled = true) =>
  useQuery({
    enabled,
    queryFn: async () =>
      (await rpcJson(
        await merchCatalogGet()
      )) as unknown as MerchCatalogResponse,
    queryKey: ["merch", "catalog"],
  });

export const useCreateMerchDesignMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (body: CreateMerchDesignBody) =>
      (await rpcJson(
        await merchDesignCreatePost({
          json: body as unknown as Record<string, unknown>,
        })
      )) as unknown as MerchDesign,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["merch", "designs"] });
    },
  });
};

export const useUpdateMerchDesignMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      id,
      ...body
    }: UpdateMerchDesignBody & { id: string }) =>
      (await rpcJson(
        await merchDesignPatch({
          json: body as unknown as Record<string, unknown>,
          param: { id },
        })
      )) as unknown as MerchDesign,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["merch", "designs"] });
    },
  });
};

export const useDeleteMerchDesignMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) =>
      rpcJson(await merchDesignDelete({ param: { id } })),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["merch", "designs"] });
    },
  });
};

export const useMerchMockupsQuery = (designId: string | null, enabled = true) =>
  useQuery({
    enabled: enabled && Boolean(designId),
    queryFn: async () =>
      (await rpcJson(
        await merchDesignMockupsGet({ param: { id: designId ?? "" } })
      )) as unknown as MerchMockup[],
    queryKey: ["merch", "designs", designId, "mockups"],
    refetchInterval: (query) =>
      query.state.data?.some(
        (mockup) => mockup.status === "queued" || mockup.status === "pending"
      )
        ? 3000
        : false,
  });

export const useRetryMerchMockupsMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (designId: string) =>
      rpcJson(await merchRetryMockupsPost({ param: { id: designId } })),
    onSuccess: async (_data, designId) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["merch", "designs"] }),
        queryClient.invalidateQueries({
          queryKey: ["merch", "designs", designId, "mockups"],
        }),
      ]);
    },
  });
};
