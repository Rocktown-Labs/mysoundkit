/* eslint-disable one-var, sort-vars, complexity, require-unicode-regexp, no-empty, no-nested-ternary, unicorn/no-nested-ternary, react-hooks/exhaustive-deps, react/exhaustive-effect-dependencies, react/todo */
import { createFileRoute, Link } from "@tanstack/react-router";
import { LocateFixed, MapPin, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { PremiumActivationCard } from "@/components/billing/premium-activation-card";
import { ArtistLeaderboardCard } from "@/components/explore/artist-leaderboard-card";
import type { LeaderboardArtist } from "@/components/explore/artist-leaderboard-card";
import { BattleCard } from "@/components/explore/battle-card";
import { ProjectCard } from "@/components/explore/project-card";
import {
  PublicCard,
  PublicCardMeta,
  PublicCardThumbnail,
} from "@/components/explore/public-card";
import { SectionHeader } from "@/components/explore/section-header";
import { StreamCard } from "@/components/explore/stream-card";
import { TrackCard } from "@/components/explore/track-card";
import { VideoCard } from "@/components/explore/video-card";
import {
  mapScopes,
  WorldAndUSAMap,
} from "@/components/explore/world-and-usa-map";
import type { MapScope } from "@/components/explore/world-and-usa-map";
import { AppImage } from "@/components/ui/app-image";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { capture } from "@/lib/analytics";
import {
  exploreLocationPhrase,
  exploreRegionSlug,
  formatExploreRegionDisplayName,
  mapScopeForDetectedLocation,
  parseExploreGeocodeResponse,
  regionTypeForMapScope,
  resolveInitialExploreRegion,
  validateExploreSearch,
} from "@/lib/explore-region";
import { SITE_URL } from "@/lib/site";
import {
  useArtistsQuery,
  useBattlesQuery,
  useListeningPartiesQuery,
  usePublicLiveExperiencesQuery,
  usePublicProjectsQuery,
  useTracksQuery,
  useVideosQuery,
} from "@/lib/soundkit-api-hooks";
import type {
  ArtistSummary,
  BattleSummary,
  PublicProjectSummary,
  VideoSummary,
} from "@/lib/soundkit-api-hooks";

const LOCATION_PROMPT_TITLES = {
    denied: "Location access declined — showing Global View",
    error: "Could not detect your location — showing Global View",
    granted: "",
    idle: "Personalize your local scene",
    prompting: "Requesting location permission...",
    unsupported: "Location access is unavailable in this browser.",
  },
  LOCATION_PROMPT_ACTIONS = {
    denied: "Enable Location",
    error: "Try Again",
    granted: "Use my location",
    idle: "Use my location",
    prompting: "Use my location",
    unsupported: "Use my location",
  },
  GEOCODE_TIMEOUT_MS = 10_000,
  readStoredExplorePreferences = () => {
    if (typeof window === "undefined") {
      return {
        savedMapScope: null,
        savedRegion: null,
        savedRegionType: null,
        savedUserLocation: null,
      };
    }

    try {
      return {
        savedMapScope: localStorage.getItem("exploreMapScope"),
        savedRegion: localStorage.getItem("exploreRegion"),
        savedRegionType: localStorage.getItem("exploreRegionType"),
        savedUserLocation: localStorage.getItem("soundkit_user_location"),
      };
    } catch {
      return {
        savedMapScope: null,
        savedRegion: null,
        savedRegionType: null,
        savedUserLocation: null,
      };
    }
  },
  computeInitialExplorePreferences = (
    search: {
      mapScope?: MapScope;
      region?: string;
      regionType?: "global" | "north-america";
    },
    restoreStorage = true
  ) => {
    const stored = restoreStorage
        ? readStoredExplorePreferences()
        : {
            savedMapScope: null,
            savedRegion: null,
            savedRegionType: null,
            savedUserLocation: null,
          },
      selection = resolveInitialExploreRegion({
        savedMapScope: stored.savedMapScope,
        savedRegion: stored.savedRegion ?? stored.savedUserLocation,
        savedRegionType: stored.savedRegionType,
        search,
      }),
      displayRegion = formatExploreRegionDisplayName(
        selection.region,
        selection.mapScope
      ),
      displayUserLocation = formatExploreRegionDisplayName(
        stored.savedUserLocation ??
          (selection.regionType === "global" ? null : selection.region),
        selection.mapScope
      );

    return {
      hasStoredLocation: Boolean(
        stored.savedUserLocation || stored.savedRegion
      ),
      mapScope: selection.mapScope,
      selectedRegion: displayRegion,
      userLocation: displayUserLocation,
    };
  };

export const Route = createFileRoute("/_explore/")({
  component: ExplorePage,
  head: () => ({
    links: [{ href: `${SITE_URL}/`, rel: "canonical" }],
  }),
  validateSearch: validateExploreSearch,
});

function ExplorePage() {
  const { upgraded } = Route.useSearch();

  return (
    <>
      {upgraded ? <PremiumActivationCard accountType="fan" /> : null}
      <LocalExplorePage />
    </>
  );
}

function LocalExplorePage() {
  const search = Route.useSearch(),
    navigate = Route.useNavigate(),
    // The initial snapshot is immutable; interactive state has its own setters.
    // eslint-disable-next-line react/hook-use-state
    [initialPreferences] = useState(() =>
      computeInitialExplorePreferences(search, false)
    ),
    [selectedRegion, setSelectedRegion] = useState<string | null>(
      initialPreferences.selectedRegion
    ),
    [mapScope, setMapScope] = useState<MapScope>(initialPreferences.mapScope),
    [userLocation, setUserLocation] = useState<string | null>(
      initialPreferences.userLocation
    ),
    [isLoadingLocation, setIsLoadingLocation] = useState(false),
    initialSearch = useRef(search),
    pageRef = useRef<HTMLDivElement>(null),
    geocodeAbortRef = useRef<AbortController | null>(null),
    isMountedRef = useRef(true),
    [locationPromptState, setLocationPromptState] = useState<
      "denied" | "error" | "granted" | "idle" | "prompting" | "unsupported"
    >(() => (initialPreferences.hasStoredLocation ? "granted" : "idle")),
    activeRegion =
      selectedRegion ??
      (mapScope === "global"
        ? "SoundKit"
        : (mapScopes.find((s) => s.id === mapScope)?.label ?? "SoundKit")),
    isGlobalView = selectedRegion === null && mapScope === "global",
    regionSlug = selectedRegion
      ? exploreRegionSlug(selectedRegion)
      : isGlobalView
        ? "all"
        : mapScope,
    exploreRegionType = regionTypeForMapScope(mapScope),
    locationPhrase = exploreLocationPhrase({
      mapScope,
      region: selectedRegion,
    }),
    regionSearch = isGlobalView
      ? "regionType=global&region=all"
      : `regionType=${exploreRegionType}&region=${regionSlug}`,
    battlesHref = `/live/battles?${regionSearch}`,
    tracksHref = `/tracks?${regionSearch}`,
    releasesHref = `/tracks?${regionSearch}&sort=date-desc`,
    artistsHref = `/artist?${regionSearch}`,
    videosHref = `/videos?${regionSearch}`,
    projectsHref = `/projects?${regionSearch}`,
    streamsHref = `/live/streams?${regionSearch}`,
    partiesHref = `/live/parties?${regionSearch}`,
    publicExploreQuery = {
      limit: 12,
      region: regionSlug,
      regionType: exploreRegionType,
      scope: "public",
    } as const,
    {
      data: topTracks = [],
      isLoading: isLoadingTopTracks,
      isError: hasTopTracksError,
      refetch: refetchTopTracks,
    } = useTracksQuery(undefined, {
      ...publicExploreQuery,
      sort: "plays-desc",
    }),
    {
      data: newTracks = [],
      isLoading: isLoadingNewTracks,
      isError: hasNewTracksError,
      refetch: refetchNewTracks,
    } = useTracksQuery(undefined, {
      ...publicExploreQuery,
      sort: "date-desc",
    }),
    {
      data: videos = [],
      isLoading: isLoadingVideos,
      isError: hasVideosError,
      refetch: refetchVideos,
    } = useVideosQuery(publicExploreQuery),
    {
      data: projects = [],
      isLoading: isLoadingProjects,
      isError: hasProjectsError,
      refetch: refetchProjects,
    } = usePublicProjectsQuery({
      limit: 12,
      region: regionSlug,
      regionType: exploreRegionType,
      sort: "date-desc",
    }),
    {
      data: artists = [],
      isLoading: isLoadingArtists,
      isError: hasArtistsError,
      refetch: refetchArtists,
    } = useArtistsQuery({
      category: "top",
      limit: 10,
      region: regionSlug,
      regionType: exploreRegionType,
      sort: "rank-asc",
    }),
    regionalLiveQuery = {
      region: regionSlug,
      regionType: exploreRegionType,
      scope: "public" as const,
    } as const,
    {
      data: battles = [],
      isLoading: isLoadingBattles,
      isError: hasBattlesError,
      refetch: refetchBattles,
    } = useBattlesQuery(regionalLiveQuery),
    {
      data: publicStreams = [],
      isLoading: isLoadingStreams,
      isError: hasStreamsError,
      refetch: refetchStreams,
    } = usePublicLiveExperiencesQuery("stream", regionalLiveQuery),
    {
      data: listeningParties = [],
      isLoading: isLoadingParties,
      isError: hasPartiesError,
      refetch: refetchParties,
    } = useListeningPartiesQuery(regionalLiveQuery),
    regionalLoading = [
      isLoadingTopTracks,
      isLoadingNewTracks,
      isLoadingVideos,
      isLoadingProjects,
      isLoadingArtists,
      isLoadingBattles,
      isLoadingStreams,
      isLoadingParties,
    ].some(Boolean),
    regionalError = [
      hasTopTracksError,
      hasNewTracksError,
      hasVideosError,
      hasProjectsError,
      hasArtistsError,
      hasBattlesError,
      hasStreamsError,
      hasPartiesError,
    ].some(Boolean),
    regionalEmpty =
      !regionalLoading &&
      !regionalError &&
      [
        topTracks,
        newTracks,
        videos,
        projects,
        artists,
        battles,
        publicStreams,
        listeningParties,
      ].every((items) => items.length === 0),
    retryRegion = () => {
      void Promise.all([
        refetchTopTracks(),
        refetchNewTracks(),
        refetchVideos(),
        refetchProjects(),
        refetchArtists(),
        refetchBattles(),
        refetchStreams(),
        refetchParties(),
      ]);
    },
    syncLocation = ({
      newMapScope,
      newRegion,
      newRegionType,
    }: {
      newMapScope: MapScope;
      newRegion: string | null;
      newRegionType: "global" | "north-america";
    }) => {
      setSelectedRegion(newRegion);
      setMapScope(newMapScope);
      const slug = newRegion
        ? exploreRegionSlug(newRegion)
        : newMapScope === "global"
          ? "all"
          : newMapScope;
      if (typeof window !== "undefined") {
        localStorage.setItem("exploreMapScope", newMapScope);
        localStorage.setItem("exploreRegion", slug);
        localStorage.setItem("exploreRegionType", newRegionType);
      }
      capture("region_selected", {
        has_region: Boolean(newRegion),
        region_type: newRegionType,
        scope: newMapScope,
      });
      navigate({
        replace: true,
        search: (prev) => ({
          ...prev,
          mapScope: newMapScope,
          region: slug,
          regionType: newRegionType,
        }),
      });
    },
    resetToGlobal = (
      nextPromptState: "denied" | "error" | "idle" | "unsupported" = "idle"
    ) => {
      setLocationPromptState(nextPromptState);
      setUserLocation(null);
      syncLocation({
        newMapScope: "global",
        newRegion: null,
        newRegionType: "global",
      });
    },
    requestLocation = () => {
      geocodeAbortRef.current?.abort();
      setIsLoadingLocation(true);

      try {
        if (!("geolocation" in navigator)) {
          resetToGlobal("unsupported");
          setIsLoadingLocation(false);
          return;
        }

        setLocationPromptState("prompting");
        navigator.geolocation.getCurrentPosition(
          async (position) => {
            if (!isMountedRef.current) {
              return;
            }
            const { latitude, longitude } = position.coords,
              controller = new AbortController();
            let didTimeout = false;
            const timeoutId = window.setTimeout(() => {
              didTimeout = true;
              controller.abort();
            }, GEOCODE_TIMEOUT_MS);

            geocodeAbortRef.current = controller;

            try {
              const response = await fetch(
                `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`,
                { signal: controller.signal }
              );
              if (!response.ok) {
                throw new Error(
                  `Reverse-geocode request failed (${response.status})`
                );
              }

              const data = parseExploreGeocodeResponse(await response.json()),
                detectedMapScope = mapScopeForDetectedLocation({
                  countryCode: data.countryCode,
                }),
                detectedRegion =
                  data.countryCode?.toUpperCase() === "US"
                    ? data.principalSubdivision || data.countryName
                    : data.countryName;
              if (!detectedRegion) {
                throw new Error("Location response did not include a region.");
              }
              if (controller.signal.aborted || !isMountedRef.current) {
                return;
              }
              setUserLocation(detectedRegion);
              localStorage.setItem("soundkit_user_location", detectedRegion);
              syncLocation({
                newMapScope: detectedMapScope,
                newRegion: detectedRegion,
                newRegionType: regionTypeForMapScope(detectedMapScope),
              });
              setLocationPromptState("granted");
            } catch {
              const isCancelled =
                !isMountedRef.current ||
                (controller.signal.aborted && !didTimeout);
              if (!isCancelled) {
                resetToGlobal("error");
              }
            } finally {
              window.clearTimeout(timeoutId);
              if (geocodeAbortRef.current === controller) {
                geocodeAbortRef.current = null;
              }
              const isCancelled =
                !isMountedRef.current ||
                (controller.signal.aborted && !didTimeout);
              if (!isCancelled) {
                setIsLoadingLocation(false);
              }
            }
          },
          () => {
            if (!isMountedRef.current) {
              return;
            }
            resetToGlobal("denied");
            setIsLoadingLocation(false);
          }
        );
      } catch {
        if (!isMountedRef.current) {
          return;
        }
        resetToGlobal("error");
        setIsLoadingLocation(false);
      }
    };

  useEffect(() => {
    isMountedRef.current = true;
    const restored = computeInitialExplorePreferences(initialSearch.current);
    // Restore browser preferences after hydration so SSR and the first render agree.
    // eslint-disable-next-line react/set-state-in-effect
    setSelectedRegion(restored.selectedRegion);
    setMapScope(restored.mapScope);
    setUserLocation(restored.userLocation);
    setLocationPromptState(restored.hasStoredLocation ? "granted" : "idle");
    if (pageRef.current) {
      pageRef.current.dataset.hydrated = "true";
    }

    return () => {
      isMountedRef.current = false;
      geocodeAbortRef.current?.abort();
    };
  }, []);

  const handleResetGlobal = () => {
    resetToGlobal();
  };

  return (
    <div
      className="min-h-screen bg-background px-4 md:px-6 lg:px-8 py-4 md:py-6 lg:py-8"
      data-hydrated="false"
      data-testid="explore-page"
      ref={pageRef}
    >
      <div className="lg:flex">
        <main className="min-w-0 flex-1">
          <section className="mb-6 md:mb-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between mb-4 md:mb-6">
              <div>
                <h1 className="text-xl md:text-2xl lg:text-3xl xl:text-4xl font-bold mb-1 md:mb-2">
                  Direct-to-fan music streaming, live beat battles, and
                  listening parties
                </h1>
                <p className="text-muted-foreground text-xs md:text-sm lg:text-base">
                  {isLoadingLocation
                    ? "Locating your region to personalize your feed..."
                    : selectedRegion
                      ? `Viewing music stats focused on ${selectedRegion}. Click another region or switch map scope.`
                      : isGlobalView
                        ? "Showing app-wide totals across all scenes. Select a continent or region on the map to filter."
                        : `Showing top music in ${activeRegion}. Click any country or state on the map.`}
                </p>
              </div>

              {/* Reset to Global View Button */}
              <div className="flex items-center gap-2 self-start sm:self-center">
                {!isGlobalView && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="gap-2"
                    onClick={handleResetGlobal}
                  >
                    <RotateCcw className="size-3.5" />
                    Reset to Global View
                  </Button>
                )}
                {userLocation && (
                  <Badge variant="outline" className="gap-1 text-xs py-1">
                    <MapPin className="size-3 text-primary" />
                    {userLocation}
                  </Badge>
                )}
              </div>
            </div>

            {locationPromptState !== "granted" && (
              <Card className="mb-4 md:mb-6 border-primary/20 bg-card/60">
                <CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
                  <div className="space-y-1">
                    <p className="text-sm font-medium">
                      {LOCATION_PROMPT_TITLES[locationPromptState]}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {locationPromptState === "denied" ||
                      locationPromptState === "error"
                        ? "You are currently browsing global app-wide totals across Africa, Europe, Asia, and the Americas."
                        : "Enable location to automatically highlight artists, battles, and drops from your state or country."}
                    </p>
                  </div>
                  {locationPromptState !== "unsupported" && (
                    <Button
                      type="button"
                      variant="outline"
                      className="gap-2 self-start md:self-center shrink-0"
                      onClick={requestLocation}
                      disabled={isLoadingLocation}
                    >
                      <LocateFixed className="size-4" />
                      {LOCATION_PROMPT_ACTIONS[locationPromptState]}
                    </Button>
                  )}
                </CardContent>
              </Card>
            )}

            <Card className="overflow-hidden border-primary/20">
              <CardContent className="p-2 md:p-4 lg:p-6">
                <WorldAndUSAMap
                  mapScope={mapScope}
                  selectedRegion={selectedRegion}
                  onRegionSelect={(region) => {
                    syncLocation({
                      newMapScope: mapScope,
                      newRegion: region,
                      newRegionType: regionTypeForMapScope(mapScope),
                    });
                  }}
                  onScopeChange={(scope) => {
                    syncLocation({
                      newMapScope: scope,
                      newRegion: null,
                      newRegionType: regionTypeForMapScope(scope),
                    });
                  }}
                />
              </CardContent>
            </Card>
          </section>

          <div className="space-y-6 md:space-y-8 lg:space-y-10 pb-8 md:pb-10 lg:pb-12">
            {regionalError ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-5"
              >
                <p>Some results for {activeRegion} could not load.</p>
                <Button onClick={retryRegion} variant="outline">
                  Try again
                </Button>
              </div>
            ) : null}
            {regionalEmpty ? (
              <section
                data-testid="regional-empty-state"
                className="rounded-xl border border-border bg-card p-6"
              >
                <h2 className="text-xl font-semibold">
                  {isGlobalView
                    ? "New scenes start here"
                    : `No releases in ${activeRegion} yet`}
                </h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  {isGlobalView
                    ? "Check back for new music, videos and live events."
                    : "Your map selection is still active. Choose another region, or explore music from across SoundKit below."}
                </p>
                {isGlobalView ? null : (
                  <Button
                    className="mt-4"
                    onClick={() =>
                      syncLocation({
                        newMapScope: "global",
                        newRegion: null,
                        newRegionType: "global",
                      })
                    }
                    variant="outline"
                  >
                    Explore all regions
                  </Button>
                )}
              </section>
            ) : null}
            {regionalEmpty && !isGlobalView ? <BroaderRecommendations /> : null}
            {/* 1. Top Songs in {location} */}
            {isLoadingTopTracks || topTracks.length > 0 ? (
              <section>
                <SectionHeader
                  description={
                    isGlobalView
                      ? "Most played tracks across the app this week"
                      : `Most played tracks in ${activeRegion} this week`
                  }
                  title={`Top Songs ${locationPhrase}`}
                  viewAllHref={tracksHref}
                />
                <HomeRail
                  empty="No songs are live for this view yet."
                  isLoading={isLoadingTopTracks}
                  items={topTracks}
                  keyForItem={(track) => track.id}
                  renderItem={(track) => (
                    <TrackCard
                      artist={track.artistName}
                      artistSlug={track.artistUsername ?? "artist"}
                      cover={track.coverArtUrl ?? "/placeholder.svg"}
                      duration={track.duration}
                      id={track.id}
                      key={track.id}
                      plays={track.plays.toLocaleString()}
                      regionSlug={track.regionSlug}
                      slug={track.slug}
                      title={track.title}
                    />
                  )}
                />
              </section>
            ) : null}

            {/* 2. New Releases in {location} */}
            {isLoadingNewTracks || newTracks.length > 0 ? (
              <section>
                <SectionHeader
                  description={
                    isGlobalView
                      ? "Fresh drops from every active scene"
                      : `Fresh tracks from artists in ${activeRegion}`
                  }
                  title={`New Releases ${locationPhrase}`}
                  viewAllHref={releasesHref}
                />
                <HomeRail
                  empty="No new releases are live for this view yet."
                  isLoading={isLoadingNewTracks}
                  items={newTracks}
                  keyForItem={(track) => track.id}
                  renderItem={(track) => (
                    <TrackCard
                      artist={track.artistName}
                      artistSlug={track.artistUsername ?? "artist"}
                      cover={track.coverArtUrl ?? "/placeholder.svg"}
                      duration={track.duration}
                      id={track.id}
                      key={track.id}
                      plays={track.plays.toLocaleString()}
                      regionSlug={track.regionSlug}
                      slug={track.slug}
                      title={track.title}
                    />
                  )}
                />
              </section>
            ) : null}

            {/* 3. Live Battles */}
            {isLoadingBattles || battles.length > 0 ? (
              <section>
                <SectionHeader
                  description={
                    isGlobalView
                      ? "Top beat battles happening across the app right now"
                      : `Vote in head-to-head producer matchups in ${activeRegion}`
                  }
                  title={`Live Battles ${locationPhrase}`}
                  viewAllHref={battlesHref}
                />
                <HomeRail
                  empty="No battles are live for this view yet."
                  isLoading={isLoadingBattles}
                  items={battles}
                  keyForItem={(battle) => battle.id}
                  renderItem={(battle) => (
                    <BattleSummaryCard battle={battle} key={battle.id} />
                  )}
                />
              </section>
            ) : null}

            {/* 4. Top Artists in {location} */}
            {isLoadingArtists || artists.length > 0 ? (
              <section>
                <SectionHeader
                  description={
                    isGlobalView
                      ? "Rising stars and established artists across the app"
                      : `Rising stars and top performers in ${activeRegion}`
                  }
                  title={`Top Artists ${locationPhrase}`}
                  viewAllHref={artistsHref}
                />
                <HomeRail
                  empty="No artists are live for this view yet."
                  isLoading={isLoadingArtists}
                  items={chunkArtists(artists, activeRegion)}
                  keyForItem={(artistGroup) =>
                    artistGroup.map((artist) => artist.slug).join("-")
                  }
                  renderItem={(artistGroup) => (
                    <div
                      className="w-[320px] shrink-0 md:w-[360px]"
                      key={artistGroup.map((artist) => artist.slug).join("-")}
                    >
                      <ArtistLeaderboardCard
                        artists={artistGroup}
                        showBorder={false}
                        type="rising"
                      />
                    </div>
                  )}
                />
              </section>
            ) : null}

            {/* 5. Featured Videos */}
            {isLoadingVideos || videos.length > 0 ? (
              <section>
                <SectionHeader
                  description={
                    isGlobalView
                      ? "Official music videos, studio sessions, and live drops from SoundKit artists"
                      : `Watch official drops and visual releases from ${activeRegion}`
                  }
                  title={`Featured Videos ${locationPhrase}`}
                  viewAllHref={videosHref}
                />
                <HomeRail
                  empty="No videos are live for this view yet."
                  isLoading={isLoadingVideos}
                  items={videos}
                  keyForItem={(video) => video.id}
                  renderItem={(video) => (
                    <div
                      className="w-[300px] shrink-0 md:w-[360px]"
                      key={video.id}
                    >
                      <VideoCard video={toExploreVideo(video)} />
                    </div>
                  )}
                />
              </section>
            ) : null}

            {/* 6. Live Streams in {location} / Featured Streams */}
            {isLoadingStreams || publicStreams.length > 0 ? (
              <section>
                <SectionHeader
                  description={
                    isGlobalView
                      ? "Real-time broadcasts, studio sessions, and DJ sets live right now"
                      : `Active live streams broadcasting in ${activeRegion}`
                  }
                  title={`Live Streams ${locationPhrase}`}
                  viewAllHref={streamsHref}
                />
                <HomeRail
                  empty="No live streams currently broadcasting. Start one from your artist dashboard!"
                  isLoading={isLoadingStreams}
                  items={publicStreams}
                  keyForItem={(stream) => stream.id}
                  renderItem={(stream) => (
                    <LiveStreamSummaryCard key={stream.id} stream={stream} />
                  )}
                />
              </section>
            ) : null}

            {/* 7. Featured Projects / Mixtapes */}
            {isLoadingProjects || projects.length > 0 ? (
              <section>
                <SectionHeader
                  description={
                    isGlobalView
                      ? "Albums, EPs, beat kits, and mixtapes from across SoundKit"
                      : `Albums, EPs, and mixtapes in ${activeRegion}`
                  }
                  title={`Featured Projects ${locationPhrase}`}
                  viewAllHref={projectsHref}
                />
                <HomeRail
                  empty="No featured projects are live for this view yet."
                  isLoading={isLoadingProjects}
                  items={projects}
                  keyForItem={(project) => project.id}
                  renderItem={(project) => (
                    <HomeProjectCard key={project.id} project={project} />
                  )}
                />
              </section>
            ) : null}

            {/* 8. Upcoming Listening Parties */}
            {isLoadingParties || listeningParties.length > 0 ? (
              <section>
                <SectionHeader
                  description={
                    isGlobalView
                      ? "Join community listening parties and track premieres with the creator"
                      : `Upcoming album listening parties in ${activeRegion}`
                  }
                  title={`Listening Parties ${locationPhrase}`}
                  viewAllHref={partiesHref}
                />
                <HomeRail
                  empty="No upcoming listening parties scheduled right now."
                  isLoading={isLoadingParties}
                  items={listeningParties}
                  keyForItem={(party) => party.id}
                  renderItem={(party) => (
                    <ListeningPartySummaryCard key={party.id} party={party} />
                  )}
                />
              </section>
            ) : null}
          </div>
        </main>
      </div>
    </div>
  );
}

function BroaderRecommendations() {
  const tracksQuery = useTracksQuery(undefined, {
    limit: 12,
    region: "all",
    regionType: "global",
    scope: "public",
    sort: "plays-desc",
  });
  if (tracksQuery.isError) {
    return (
      <section className="rounded-xl border p-5">
        <p>Recommendations could not load.</p>
        <Button
          onClick={() => {
            void tracksQuery.refetch();
          }}
          variant="outline"
        >
          Retry recommendations
        </Button>
      </section>
    );
  }
  if (!tracksQuery.isLoading && !tracksQuery.data?.length) {
    return null;
  }
  return (
    <section
      aria-label="Music from across SoundKit"
      data-testid="broader-recommendations"
    >
      <SectionHeader
        title="Discover across SoundKit"
        description="These recommendations are from all regions, outside your current map selection."
        viewAllHref="/tracks?region=all&regionType=global"
      />
      <HomeRail
        empty=""
        isLoading={tracksQuery.isLoading}
        items={tracksQuery.data ?? []}
        keyForItem={(track) => track.id}
        renderItem={(track) => (
          <TrackCard
            artist={track.artistName}
            artistSlug={track.artistUsername ?? "artist"}
            cover={track.coverArtUrl ?? "/placeholder.svg"}
            duration={track.duration}
            id={track.id}
            plays={track.plays.toLocaleString()}
            regionSlug={track.regionSlug}
            slug={track.slug}
            title={track.title}
          />
        )}
      />
    </section>
  );
}

function HomeRail<T>({
  empty,
  isLoading,
  items,
  keyForItem,
  renderItem,
}: {
  empty: string;
  isLoading: boolean;
  items: T[];
  keyForItem: (item: T) => string;
  renderItem: (item: T) => ReactNode;
}) {
  if (!(isLoading || items.length > 0)) {
    return (
      <div className="rounded-lg border border-dashed p-6 text-muted-foreground text-sm">
        {empty}
      </div>
    );
  }

  return (
    <div
      className="max-w-full overflow-x-auto overscroll-x-contain pb-2 snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      data-testid="home-rail"
    >
      <div className="flex w-max gap-3 md:gap-4">
        {items.map((item) => (
          <div className="snap-start" key={keyForItem(item)}>
            {renderItem(item)}
          </div>
        ))}
      </div>
    </div>
  );
}

const formatCompactCount = (value?: number | null) => {
    if (!value) {
      return "0";
    }

    if (value >= 1_000_000) {
      return `${(value / 1_000_000).toFixed(1)}M`;
    }

    if (value >= 1000) {
      return `${Math.round(value / 1000)}K`;
    }

    return value.toLocaleString();
  },
  toLeaderboardArtist = (
    artist: ArtistSummary,
    index: number,
    activeRegion: string
  ): LeaderboardArtist => ({
    avatar: artist.avatarUrl ?? "/soundkit-default-avatar.svg",
    genre: artist.genre,
    location: artist.location || artist.state || activeRegion,
    name: artist.name,
    rank:
      typeof artist.rank === "number" && artist.rank > 0
        ? artist.rank
        : index + 1,
    slug: artist.username,
    stats: {
      followers: formatCompactCount(artist.followers),
      plays: formatCompactCount(artist.weeklyPlays),
    },
    verified: artist.verified,
  }),
  chunkArtists = (artists: ArtistSummary[], activeRegion: string) => {
    const leaderboardArtists = artists.map((artist, index) =>
      toLeaderboardArtist(artist, index, activeRegion)
    );

    return [
      leaderboardArtists.slice(0, 5),
      leaderboardArtists.slice(5, 10),
    ].filter((group) => group.length > 0);
  },
  toExploreVideo = (video: VideoSummary) => ({
    creator: {
      avatarUrl: video.creatorAvatarUrl ?? null,
      name: video.creatorName ?? "SoundKit creator",
      slug: video.creatorUsername ?? "artist",
    },
    duration: video.duration ?? "0:00",
    id: video.id,
    playbackPolicy: video.playbackPolicy,
    regionSlug: video.regionSlug,
    slug: video.slug,
    status: video.status,
    thumbnail: video.thumbnailUrl ?? "/placeholder.svg",
    title: video.title,
    verifiedOnPlatform: video.verifiedOnPlatform,
    videoKind: video.videoKind,
    viewCount: video.viewCount ?? "0",
  });

function BattleSummaryCard({ battle }: { battle: BattleSummary }) {
  const tracks = battle.tracks ?? [];

  return (
    <div className="w-[320px] shrink-0 md:w-[360px]">
      <BattleCard
        currentRound={battle.round?.current ?? 1}
        format={battle.format}
        genre={battle.genre}
        hasPlayedTurn={battle.hasPlayedTurn}
        id={battle.id}
        isLive={battle.status === "live"}
        isPremiumUser={battle.visibility !== "premium_only"}
        isVoting={battle.round?.isVoting ?? false}
        joinMode={battle.joinMode}
        participants={battle.participants}
        phaseEndsAt={battle.phaseEndsAt}
        queueSize={battle.queueSize}
        replayStatus={battle.replayStatus}
        replayVideoId={battle.replayVideoId}
        startsAt={battle.startsAt}
        status={battle.status}
        title={battle.title}
        totalRounds={battle.round?.total}
        track1={
          tracks[0]
            ? {
                artist: tracks[0].artist,
                cover: tracks[0].cover ?? "",
                title: tracks[0].title,
                votes: tracks[0].votes,
              }
            : undefined
        }
        track2={
          tracks[1]
            ? {
                artist: tracks[1].artist,
                cover: tracks[1].cover ?? "",
                title: tracks[1].title,
                votes: tracks[1].votes,
              }
            : undefined
        }
        views={`${battle.viewerCount.toLocaleString()} viewers`}
      />
    </div>
  );
}

function LiveStreamSummaryCard({
  stream,
}: {
  stream: {
    creatorAvatar?: string | null;
    creatorName?: string | null;
    genre?: string | null;
    id: string;
    status: string;
    title: string;
    viewerCount: number;
  };
}) {
  return (
    <div className="w-[320px] shrink-0 md:w-[360px]">
      <StreamCard
        creatorAvatar={stream.creatorAvatar}
        creatorName={stream.creatorName}
        genre={stream.genre}
        id={stream.id}
        status={stream.status}
        title={stream.title}
        viewerCount={stream.viewerCount}
      />
    </div>
  );
}

function ListeningPartySummaryCard({
  party,
}: {
  party: {
    description?: string | null;
    genre?: string | null;
    id: string;
    scheduledStartAt: string;
    status: string;
    title: string;
  };
}) {
  const isLive = party.status === "live";

  return (
    <Link
      className="block w-[260px] shrink-0 md:w-[300px]"
      params={{ id: party.id }}
      to="/live/parties/$id"
    >
      <PublicCard>
        <PublicCardThumbnail>
          <AppImage
            alt={`${party.title} thumbnail`}
            className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            height={720}
            layout="constrained"
            loading="lazy"
            src="/summer-music-album-cover.webp"
            width={1280}
          />
          <Badge
            className="absolute top-2 left-2 font-bold text-[10px]"
            variant={isLive ? "destructive" : "secondary"}
          >
            {isLive ? "Live Party" : "Upcoming Party"}
          </Badge>
        </PublicCardThumbnail>
        <PublicCardMeta className="space-y-1.5">
          <h4 className="line-clamp-1 font-semibold text-sm text-foreground">
            {party.title}
          </h4>
          <p className="line-clamp-1 text-xs text-muted-foreground">
            {party.description || "Community Album Premiere & Listening Room"}
          </p>
          <div className="flex items-center justify-between pt-1 text-[11px] text-muted-foreground">
            <span>{party.genre ?? "Album Premiere"}</span>
            <span className="font-mono text-primary">
              {new Date(party.scheduledStartAt).toLocaleDateString([], {
                day: "numeric",
                month: "short",
              })}
            </span>
          </div>
        </PublicCardMeta>
      </PublicCard>
    </Link>
  );
}

function HomeProjectCard({ project }: { project: PublicProjectSummary }) {
  return (
    <div className="w-[220px] shrink-0">
      <ProjectCard project={project} />
    </div>
  );
}
